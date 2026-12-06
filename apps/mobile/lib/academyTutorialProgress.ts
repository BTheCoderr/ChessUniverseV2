/**
 * Generated from ../../src/lib/academyTutorialProgress.ts (the website's guided Academy).
 * Do not edit directly. Regenerate: node scripts/sync-mobile-academy.mjs
 */
/**
 * Guided Academy progress: what counts as complete, how it is stored on the
 * device, and how it syncs with the signed-in Chess Universe account.
 *
 * Storage and network are injected, so the website (localStorage), the native
 * iOS app (AsyncStorage) and the tests (in-memory fakes) share this logic.
 * The native copy in apps/mobile/lib is generated:
 *   node scripts/sync-mobile-academy.mjs
 *
 * Rules:
 * - A lesson is awarded automatically when all of its exercises are solved.
 *   There is no manual "mark complete".
 * - Progress only grows. Merging is a union, so lessons completed in the first
 *   native release (or on another device) are never taken away.
 * - Device progress is stored per owner ("guest" or the user id). One account's
 *   progress is never shown to, or uploaded for, another account.
 * - Guest progress moves into the first account that signs in, once.
 * - Saves on one device never overwrite each other: each is applied to the
 *   progress stored at that moment, even while an account request is in flight.
 */
import { TUTORIAL_LESSONS, type TutorialLesson } from "./academyTutorial.ts";

export type TutorialProgress = {
  /** Completed lesson ids. */
  lessons: string[];
  /** Solved exercise ids. */
  exercises: string[];
};

export type TutorialStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export type TutorialRemote = {
  /**
   * The account's `player_progress.preferences` object. Resolve `{}` when the
   * account has no row yet and `null` when the request failed.
   */
  loadPreferences(userId: string): Promise<Record<string, unknown> | null>;
  /** Resolve true only when the write was confirmed. */
  savePreferences(userId: string, preferences: Record<string, unknown>): Promise<boolean>;
};

export type TutorialStoreOptions = {
  storage: TutorialStorage;
  remote?: TutorialRemote | null;
  /** Unscoped key written by the first native release (a JSON array of lesson ids). */
  legacyKey?: string;
  lessons?: readonly TutorialLesson[];
};

export type TutorialLoadResult = { progress: TutorialProgress; synced: boolean };
export type TutorialSaveResult = TutorialLoadResult & { lessonCompleted: string | null };

export const TUTORIAL_GUEST_OWNER = "guest";
/**
 * Progress migrated from the unscoped key of the first native release. That
 * key cannot say which person made the progress, so it is only ever shown to
 * the signed-out guest on this device and is never merged into an account.
 * (Signed-in players of that release already had their progress synced.)
 */
export const TUTORIAL_LEGACY_OWNER = "device-legacy";
/** Field the first native release already uses for completed lesson ids. */
export const TUTORIAL_REMOTE_LESSONS_FIELD = "mobileAcademyComplete";
export const TUTORIAL_REMOTE_EXERCISES_FIELD = "academyExercises";

const STORAGE_KEY_PREFIX = "academy-tutorial-v1:";
const MAX_IDS = 400;
const MAX_ID_LENGTH = 80;

export function tutorialStorageKey(owner: string) {
  return `${STORAGE_KEY_PREFIX}${owner}`;
}

export function emptyTutorialProgress(): TutorialProgress {
  return { lessons: [], exercises: [] };
}

function idList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= MAX_ID_LENGTH);
  return [...new Set(ids)].slice(0, MAX_IDS);
}

/**
 * Accepts the current `{ lessons, exercises }` shape or the legacy array of
 * lesson ids. Unknown ids are kept: they may come from a newer app version.
 */
export function normalizeTutorialProgress(value: unknown): TutorialProgress {
  if (Array.isArray(value)) return { lessons: idList(value), exercises: [] };
  if (!value || typeof value !== "object") return emptyTutorialProgress();
  const record = value as Record<string, unknown>;
  return { lessons: idList(record.lessons), exercises: idList(record.exercises) };
}

/** Add every lesson whose exercises are all solved. */
export function awardCompletedLessons(
  progress: TutorialProgress,
  lessons: readonly TutorialLesson[] = TUTORIAL_LESSONS,
): TutorialProgress {
  const solved = new Set(progress.exercises);
  const earned = lessons
    .filter((lesson) => lesson.exercises.length > 0 && lesson.exercises.every((exercise) => solved.has(exercise.id)))
    .map((lesson) => lesson.id);
  return { lessons: idList([...progress.lessons, ...earned]), exercises: progress.exercises };
}

export function mergeTutorialProgress(
  left: unknown,
  right: unknown,
  lessons: readonly TutorialLesson[] = TUTORIAL_LESSONS,
): TutorialProgress {
  const a = normalizeTutorialProgress(left);
  const b = normalizeTutorialProgress(right);
  return awardCompletedLessons(
    { lessons: idList([...a.lessons, ...b.lessons]), exercises: idList([...a.exercises, ...b.exercises]) },
    lessons,
  );
}

export function sameTutorialProgress(left: TutorialProgress, right: TutorialProgress) {
  const same = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join("\n") === [...b].sort().join("\n");
  return same(left.lessons, right.lessons) && same(left.exercises, right.exercises);
}

/**
 * Record a solved exercise. Only ids from the curriculum count, and the lesson
 * is awarded here — and only here — once every one of its exercises is solved.
 */
export function recordExerciseSolved(
  progress: TutorialProgress,
  exerciseId: string,
  lessons: readonly TutorialLesson[] = TUTORIAL_LESSONS,
): { progress: TutorialProgress; lessonCompleted: string | null } {
  const current = normalizeTutorialProgress(progress);
  const lesson = lessons.find((item) => item.exercises.some((exercise) => exercise.id === exerciseId));
  if (!lesson) return { progress: current, lessonCompleted: null };

  const next = awardCompletedLessons({ lessons: current.lessons, exercises: idList([...current.exercises, exerciseId]) }, lessons);
  const newlyCompleted = !current.lessons.includes(lesson.id) && next.lessons.includes(lesson.id);
  return { progress: next, lessonCompleted: newlyCompleted ? lesson.id : null };
}

export function isLessonComplete(progress: TutorialProgress, lessonId: string) {
  return progress.lessons.includes(lessonId);
}

export function solvedExerciseCount(progress: TutorialProgress, lesson: TutorialLesson) {
  const solved = new Set(progress.exercises);
  return lesson.exercises.filter((exercise) => solved.has(exercise.id)).length;
}

export function completedLessonCount(progress: TutorialProgress, lessons: readonly TutorialLesson[] = TUTORIAL_LESSONS) {
  return lessons.filter((lesson) => progress.lessons.includes(lesson.id)).length;
}

/** Index of the first exercise that still needs solving (0 when all are solved). */
export function nextExerciseIndex(progress: TutorialProgress, lesson: TutorialLesson) {
  const solved = new Set(progress.exercises);
  const index = lesson.exercises.findIndex((exercise) => !solved.has(exercise.id));
  return index < 0 ? 0 : index;
}

export function tutorialProgressFromPreferences(preferences: unknown): TutorialProgress {
  if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) return emptyTutorialProgress();
  const record = preferences as Record<string, unknown>;
  return {
    lessons: idList(record[TUTORIAL_REMOTE_LESSONS_FIELD]),
    exercises: idList(record[TUTORIAL_REMOTE_EXERCISES_FIELD]),
  };
}

/** Write progress into the preferences object without touching any other setting. */
export function preferencesWithTutorialProgress(preferences: Record<string, unknown> | null | undefined, progress: TutorialProgress) {
  return {
    ...(preferences ?? {}),
    [TUTORIAL_REMOTE_LESSONS_FIELD]: progress.lessons,
    [TUTORIAL_REMOTE_EXERCISES_FIELD]: progress.exercises,
  };
}

async function readProgress(storage: TutorialStorage, key: string): Promise<TutorialProgress | null> {
  try {
    const raw = await storage.getItem(key);
    return raw ? normalizeTutorialProgress(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

async function writeProgress(storage: TutorialStorage, key: string, progress: TutorialProgress) {
  try {
    await storage.setItem(key, JSON.stringify(progress));
  } catch {
    // Progress stays usable for this session when device storage is unavailable.
  }
}

async function removeKey(storage: TutorialStorage, key: string) {
  try {
    await storage.removeItem(key);
  } catch {
    // Nothing else to do: the next load retries.
  }
}

// Device reads and writes for one owner run one at a time. Without this, two
// exercises saved together (or one saved while a slow account request was
// still in flight) would each start from the same stored progress and the
// later write would drop the other one's exercise. Network requests are never
// made while the turn is held, so saving stays instant on a slow connection.
const turns = new WeakMap<TutorialStorage, Map<string, Promise<unknown>>>();
function inTurn<R>(storage: TutorialStorage, key: string, task: () => Promise<R>): Promise<R> {
  let keys = turns.get(storage);
  if (!keys) turns.set(storage, (keys = new Map()));
  const queue = keys;
  const run = (queue.get(key) ?? Promise.resolve()).then(task);
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  queue.set(key, settled);
  void settled.then(() => {
    if (queue.get(key) === settled) queue.delete(key);
  });
  return run;
}

/** Merge `incoming` into what is stored now, not into progress read earlier. */
function mergeIntoStored(storage: TutorialStorage, ownerKey: string, incoming: TutorialProgress, lessons: readonly TutorialLesson[]) {
  return inTurn(storage, ownerKey, async () => {
    const stored = (await readProgress(storage, ownerKey)) ?? emptyTutorialProgress();
    const merged = mergeTutorialProgress(stored, incoming, lessons);
    if (!sameTutorialProgress(merged, stored)) await writeProgress(storage, ownerKey, merged);
    return merged;
  });
}

function isEmpty(progress: TutorialProgress | null) {
  return !progress || (progress.lessons.length === 0 && progress.exercises.length === 0);
}

/** Guest view = guest progress plus anything migrated from the unscoped legacy key. */
async function withLegacy(storage: TutorialStorage, progress: TutorialProgress, lessons: readonly TutorialLesson[]) {
  const legacy = await readProgress(storage, tutorialStorageKey(TUTORIAL_LEGACY_OWNER));
  return legacy ? mergeTutorialProgress(progress, legacy, lessons) : progress;
}

async function loadRemote(remote: TutorialRemote, userId: string) {
  try {
    return await remote.loadPreferences(userId);
  } catch {
    return null;
  }
}

async function saveRemote(remote: TutorialRemote, userId: string, preferences: Record<string, unknown>) {
  try {
    return await remote.savePreferences(userId, preferences);
  } catch {
    return false;
  }
}

/**
 * Read this owner's progress from the device and, when signed in, merge it
 * with the account. Never uploads anything when the account could not be read,
 * so a failed request cannot overwrite other saved preferences.
 */
export async function loadTutorialProgress(options: TutorialStoreOptions, userId: string | null): Promise<TutorialLoadResult> {
  const { storage, remote, legacyKey } = options;
  const lessons = options.lessons ?? TUTORIAL_LESSONS;
  const owner = userId ?? TUTORIAL_GUEST_OWNER;
  const ownerKey = tutorialStorageKey(owner);

  // First launch after updating from the release that used one unscoped key:
  // move it to the device-legacy bucket (guest view only, never an account).
  const legacy = legacyKey ? await readProgress(storage, legacyKey) : null;
  if (legacy) {
    await mergeIntoStored(storage, tutorialStorageKey(TUTORIAL_LEGACY_OWNER), legacy, lessons);
    if (legacyKey) await removeKey(storage, legacyKey);
  }

  const progress = await inTurn(storage, ownerKey, async () => {
    const stored = await readProgress(storage, ownerKey);
    let current = mergeTutorialProgress(stored, null, lessons);
    let dirty = stored !== null && !sameTutorialProgress(stored, current);

    // Lessons finished as a guest in this release belong to the first account that signs in.
    const guest = userId ? await readProgress(storage, tutorialStorageKey(TUTORIAL_GUEST_OWNER)) : null;
    if (!isEmpty(guest)) {
      current = mergeTutorialProgress(current, guest, lessons);
      dirty = true;
    }

    if (dirty) await writeProgress(storage, ownerKey, current);
    if (guest) await removeKey(storage, tutorialStorageKey(TUTORIAL_GUEST_OWNER));
    return current;
  });

  if (!userId) return { progress: await withLegacy(storage, progress, lessons), synced: false };
  if (!remote) return { progress, synced: false };

  const preferences = await loadRemote(remote, userId);
  if (preferences === null) return { progress, synced: false };

  // Exercises saved on this device while the account was being read are kept.
  const account = tutorialProgressFromPreferences(preferences);
  const merged = await mergeIntoStored(storage, ownerKey, account, lessons);
  if (sameTutorialProgress(merged, account)) return { progress: merged, synced: true };

  const synced = await saveRemote(remote, userId, preferencesWithTutorialProgress(preferences, merged));
  return { progress: merged, synced };
}

/** Persist a solved exercise for this owner, on the device first and then on the account. */
export async function saveExerciseSolved(
  options: TutorialStoreOptions,
  userId: string | null,
  exerciseId: string,
): Promise<TutorialSaveResult> {
  const { storage, remote } = options;
  const lessons = options.lessons ?? TUTORIAL_LESSONS;
  const ownerKey = tutorialStorageKey(userId ?? TUTORIAL_GUEST_OWNER);

  const { progress, lessonCompleted } = await inTurn(storage, ownerKey, async () => {
    const stored = await readProgress(storage, ownerKey);
    const saved = recordExerciseSolved(stored ?? emptyTutorialProgress(), exerciseId, lessons);
    await writeProgress(storage, ownerKey, saved.progress);
    return saved;
  });

  if (!userId) return { progress: await withLegacy(storage, progress, lessons), synced: false, lessonCompleted };
  if (!remote) return { progress, synced: false, lessonCompleted };

  const preferences = await loadRemote(remote, userId);
  if (preferences === null) return { progress, synced: false, lessonCompleted };

  const merged = await mergeIntoStored(storage, ownerKey, tutorialProgressFromPreferences(preferences), lessons);
  const synced = await saveRemote(remote, userId, preferencesWithTutorialProgress(preferences, merged));
  return { progress: merged, synced, lessonCompleted };
}

/** Remove one owner's device progress, e.g. after that account was deleted. */
export async function clearTutorialProgress(storage: TutorialStorage, owner: string) {
  await removeKey(storage, tutorialStorageKey(owner));
}

import { FEEDBACK_SETTINGS_KEY } from "./feedback.ts";
import { GAME_LIBRARY_KEY, GAME_LIBRARY_TOMBSTONES_KEY } from "./gameLibrary.ts";
import { HISTORY_PROGRESS_KEY } from "./historyProgress.ts";
import { PUZZLE_PROGRESS_KEY } from "./puzzles.ts";

export const LOCAL_PLAYER_OWNER_KEY = "chess-universe-local-player-owner-v1";

/**
 * Synced data: the account is the source of truth, so the browser copy is
 * simply removed when another account signs in or the player signs out.
 */
const PLAYER_SCOPED_KEYS = [
  GAME_LIBRARY_KEY,
  GAME_LIBRARY_TOMBSTONES_KEY,
  HISTORY_PROGRESS_KEY,
  PUZZLE_PROGRESS_KEY,
  FEEDBACK_SETTINGS_KEY,
  "chess-universe-practice-v2",
  "chess-universe-online-game",
  "chess-universe-learning-help",
];

/**
 * Academy and puzzle-training progress that only lives in this browser. It is
 * kept per owner (an account id or "guest"): when owners change it is set
 * aside under `${key}@${owner}` and the next owner's copy is restored, so one
 * account never sees another's progress and nothing is lost on sign-out.
 * Keys mirror the constants in academyProgress, academyPlacement,
 * academyReviewState, endgameLessons, pieceSchools, opponentResponseLessons,
 * multiMovePuzzles and puzzleMastery (verified by tests).
 */
export const OWNER_STASHED_KEYS = [
  "chess-universe-academy-core-progress-v1",
  "chess-universe-academy-placement-v1",
  "chess-universe-adaptive-review-v1",
  "chess-universe-academy-activity-v1",
  "chess-universe-endgames-v1",
  "chess-universe-piece-schools-v1",
  "chess-universe-opponent-response-v1",
  "chess-universe-multi-move-v1",
  "chess-universe-puzzle-mastery-v1",
  "chess-universe-puzzle-streak-v1",
] as const;

export const GUEST_OWNER = "guest";
/** Guided-lesson progress is already stored per owner (academy-tutorial-v1:<owner>). */
const GUIDED_LESSON_PREFIX = "chess-universe-academy-tutorial-v1:";

type KeyValueStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const stashKey = (key: string, owner: string) => `${key}@${owner}`;

function stash(storage: KeyValueStorage, owner: string) {
  for (const key of OWNER_STASHED_KEYS) {
    const value = storage.getItem(key);
    if (value !== null) storage.setItem(stashKey(key, owner), value);
    else storage.removeItem(stashKey(key, owner));
    storage.removeItem(key);
  }
}

function restore(storage: KeyValueStorage, owner: string) {
  for (const key of OWNER_STASHED_KEYS) {
    const value = storage.getItem(stashKey(key, owner));
    if (value !== null) {
      storage.setItem(key, value);
      storage.removeItem(stashKey(key, owner));
    }
  }
}

function hasStash(storage: KeyValueStorage, owner: string) {
  return OWNER_STASHED_KEYS.some((key) => storage.getItem(stashKey(key, owner)) !== null);
}

function forgetOwner(storage: KeyValueStorage, owner: string) {
  for (const key of OWNER_STASHED_KEYS) storage.removeItem(stashKey(key, owner));
  storage.removeItem(`${GUIDED_LESSON_PREFIX}${owner}`);
}

/** Returns true when a different account was previously active in this browser. */
export function prepareLocalDataForUser(userId: string, storage: KeyValueStorage | null = browserStorage()) {
  if (!storage || !userId) return false;

  try {
    const owner = storage.getItem(LOCAL_PLAYER_OWNER_KEY);
    const switched = Boolean(owner && owner !== userId);

    if (switched && owner) {
      for (const key of PLAYER_SCOPED_KEYS) storage.removeItem(key);
      stash(storage, owner);
      restore(storage, userId);
    } else if (!owner && hasStash(storage, userId)) {
      // Returning account on a browser that was used as a guest: keep the
      // guest's work as the guest's, and bring back this account's own.
      stash(storage, GUEST_OWNER);
      restore(storage, userId);
    }
    // First sign-in from a guest session with no saved account copy: the
    // guest's local progress becomes this account's.

    storage.setItem(LOCAL_PLAYER_OWNER_KEY, userId);
    return switched;
  } catch {
    // Private browsing may block localStorage; account data still remains protected by RLS.
    return false;
  }
}

/**
 * Sign-out (default): remove synced copies and set this account's local-only
 * progress aside so the next person starts clean.
 * Account deletion (`forgetAccount`): remove everything this account left in
 * the browser, including set-aside progress and guided-lesson progress.
 */
export function clearLocalPlayerData(
  options: { forgetAccount?: boolean } = {},
  storage: KeyValueStorage | null = browserStorage()
) {
  if (!storage) return;

  try {
    const owner = storage.getItem(LOCAL_PLAYER_OWNER_KEY);
    for (const key of PLAYER_SCOPED_KEYS) storage.removeItem(key);
    if (owner) {
      if (options.forgetAccount) {
        for (const key of OWNER_STASHED_KEYS) storage.removeItem(key);
        forgetOwner(storage, owner);
      } else {
        stash(storage, owner);
      }
      restore(storage, GUEST_OWNER);
    }
    storage.removeItem(LOCAL_PLAYER_OWNER_KEY);
  } catch {
    // Nothing else is required when browser storage is unavailable.
  }
}

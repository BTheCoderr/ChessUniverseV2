import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Chess } from "chess.js";
import { TUTORIAL_BLACK_FIRST_FEN, TUTORIAL_LESSONS, tutorialLessonById } from "../src/lib/academyTutorial.ts";
import {
  attemptMove,
  buildDemoFrames,
  castlingRookMove,
  currentHint,
  currentStep,
  exercisePlayerColor,
  playOpponentStep,
  requestHint,
  startExercise,
  validateTutorialLessons,
} from "../src/lib/academyTutorialEngine.ts";
import {
  TUTORIAL_GUEST_OWNER,
  clearTutorialProgress,
  completedLessonCount,
  emptyTutorialProgress,
  isLessonComplete,
  loadTutorialProgress,
  recordExerciseSolved,
  saveExerciseSolved,
  solvedExerciseCount,
  tutorialStorageKey,
} from "../src/lib/academyTutorialProgress.ts";

const source = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

function exerciseById(id) {
  for (const lesson of TUTORIAL_LESSONS) {
    const exercise = lesson.exercises.find((item) => item.id === id);
    if (exercise) return exercise;
  }
  throw new Error(`No exercise ${id}`);
}

/** Play the first accepted move at every step and let the scripted opponent reply. */
function solve(exercise) {
  let state = startExercise(exercise);
  let guard = 0;
  while (!state.complete) {
    if (++guard > 40) throw new Error(`${exercise.id} never completes`);
    const step = currentStep(exercise, state);
    if (step.actor === "opponent") {
      state = playOpponentStep(exercise, state).state;
      continue;
    }
    const uci = step.accept[0];
    const outcome = attemptMove(exercise, state, uci.slice(0, 2), uci.slice(2, 4));
    assert.equal(outcome.kind, "correct", `${exercise.id}: ${uci} should be accepted`);
    state = outcome.state;
  }
  return state;
}

/** A device: key-value storage that survives "reloads" of the app. */
function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    async getItem(key) { return items.has(key) ? items.get(key) : null; },
    async setItem(key, value) { items.set(key, value); },
    async removeItem(key) { items.delete(key); },
  };
}

/** The account table: one preferences object per user, as row-level security exposes it. */
function accountTable(rows = {}) {
  const table = {
    rows: structuredClone(rows),
    writes: [],
    failReads: false,
    failWrites: false,
    async loadPreferences(userId) {
      if (table.failReads) return null;
      return structuredClone(table.rows[userId] ?? {});
    },
    async savePreferences(userId, preferences) {
      if (table.failWrites) return false;
      table.writes.push({ userId, preferences: structuredClone(preferences) });
      table.rows[userId] = structuredClone(preferences);
      return true;
    },
  };
  return table;
}

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const FIRST_LESSON = TUTORIAL_LESSONS[0];

test("guided curriculum is sound: every scripted move is legal and every lesson teaches on a board", () => {
  assert.deepEqual(validateTutorialLessons(), []);

  // Lesson ids are the ones iOS 1.0 already stored, so earlier progress still matches.
  assert.deepEqual(
    TUTORIAL_LESSONS.map((lesson) => lesson.id),
    ["board-basics", "safe-king", "checks-captures", "rook-endings"]
  );

  for (const lesson of TUTORIAL_LESSONS) {
    assert.ok(lesson.objectives.length >= 2, `${lesson.id} needs clear learning objectives`);
    assert.ok(lesson.exercises.length >= 2, `${lesson.id} needs interactive exercises`);
    assert.ok(lesson.demo.steps.length >= 4, `${lesson.id} needs a guided demonstration`);
    assert.equal(tutorialLessonById(lesson.id), lesson);

    for (const exercise of lesson.exercises) {
      assert.ok(exercise.id.startsWith(`${lesson.id}/`));
      assert.ok(new Chess(exercise.fen), `${exercise.id} starts from a valid position`);
      assert.ok(exercise.goal.length > 20);
      assert.ok(exercise.steps.some((step) => step.actor === "player"));
    }
  }
});

test("lessons respect the Black-first rule: Black opens the demonstration and the learner plays Black", () => {
  const blackFirst = TUTORIAL_LESSONS.filter((lesson) => lesson.blackFirst);
  assert.ok(blackFirst.length >= 3);

  for (const lesson of blackFirst) {
    assert.equal(lesson.demo.fen, TUTORIAL_BLACK_FIRST_FEN);
    assert.equal(lesson.demo.orientation, "b");
    const frames = buildDemoFrames(lesson.demo);
    assert.equal(frames[0].move.color, "b");
    assert.ok(frames[0].move.label.startsWith("…"));
    for (const exercise of lesson.exercises) {
      assert.equal(exercisePlayerColor(exercise), "b", `${exercise.id} is played as Black`);
      assert.equal(exercise.orientation, "b");
    }
  }

  // The first exercise of the Academy is the Black-first opening move itself.
  assert.equal(FIRST_LESSON.exercises[0].fen, TUTORIAL_BLACK_FIRST_FEN);
});

test("demonstrations produce one animated frame per move, including the rook when castling", () => {
  for (const lesson of TUTORIAL_LESSONS) {
    const frames = buildDemoFrames(lesson.demo);
    assert.equal(frames.length, lesson.demo.steps.length);
    for (const frame of frames) {
      assert.ok(frame.note.length > 10);
      assert.notEqual(frame.move.from, frame.move.to);
    }
  }

  const castling = buildDemoFrames(tutorialLessonById("safe-king").demo).find((frame) => frame.move.san === "O-O");
  assert.ok(castling, "the king-safety demonstration castles");
  assert.deepEqual(castlingRookMove(castling.move, castling.fen), { from: "h8", to: "f8" });
  assert.equal(castlingRookMove({ from: "e7", to: "e5" }, FIRST_LESSON.exercises[0].fen), null);
});

test("an incorrect move is rejected with feedback about that move and the position is unchanged", () => {
  const exercise = exerciseById("board-basics/claim");
  const start = startExercise(exercise);

  const outcome = attemptMove(exercise, start, "a7", "a6");
  assert.equal(outcome.kind, "wrong");
  assert.match(outcome.feedback, /…a6/);
  assert.equal(outcome.state.fen, start.fen);
  assert.equal(outcome.state.stepIndex, 0);
  assert.equal(outcome.state.complete, false);
  assert.equal(outcome.state.mistakes, 1);
  assert.equal(outcome.state.totalMistakes, 1);
  assert.equal(start.mistakes, 0, "attemptMove never mutates the state it was given");

  // A scripted explanation for a specific tempting move.
  const castle = exerciseById("safe-king/clear-and-castle");
  let state = attemptMove(castle, startExercise(castle), "f8", "c5").state;
  state = playOpponentStep(castle, state).state;
  const byHand = attemptMove(castle, state, "e8", "f8");
  assert.equal(byHand.kind, "wrong");
  assert.match(byHand.feedback, /gives up castling/);

  // A computed consequence: the move loses material or allows mate.
  const captures = exerciseById("checks-captures/captures");
  const hung = attemptMove(captures, startExercise(captures), "d5", "b7");
  assert.equal(hung.kind, "wrong");
  assert.match(hung.feedback, /White answers Rxb7 and wins your queen/);

  const backRank = exerciseById("checks-captures/best-reply");
  const mated = attemptMove(backRank, startExercise(backRank), "a8", "e8");
  assert.equal(mated.kind, "wrong");
  assert.match(mated.feedback, /Rxe8#, which is checkmate/);
});

test("every legal wrong move at every step gets an explanation and never advances the exercise", () => {
  let wrongMoves = 0;

  for (const lesson of TUTORIAL_LESSONS) {
    for (const exercise of lesson.exercises) {
      let state = startExercise(exercise);
      while (!state.complete) {
        const step = currentStep(exercise, state);
        if (step.actor === "opponent") {
          state = playOpponentStep(exercise, state).state;
          continue;
        }

        for (const move of new Chess(state.fen).moves({ verbose: true })) {
          const outcome = attemptMove(exercise, state, move.from, move.to);
          if (outcome.kind === "correct") continue;
          wrongMoves += 1;
          assert.equal(outcome.kind, "wrong", `${exercise.id}: ${move.san}`);
          assert.ok(outcome.feedback.length > 30, `${exercise.id}: ${move.san} needs real feedback`);
          assert.match(outcome.feedback, /^You played |[.!]$/);
          assert.equal(outcome.state.fen, state.fen);
          assert.equal(outcome.state.stepIndex, state.stepIndex);
          assert.equal(outcome.state.complete, false);
        }

        const uci = step.accept[0];
        state = attemptMove(exercise, state, uci.slice(0, 2), uci.slice(2, 4)).state;
      }
    }
  }

  assert.ok(wrongMoves > 300, "the curriculum was exercised against hundreds of wrong moves");
});

test("illegal attempts explain the rule instead of counting as mistakes", () => {
  const exercise = exerciseById("board-basics/claim");
  const start = startExercise(exercise);

  const empty = attemptMove(exercise, start, "e5", "e4");
  assert.equal(empty.kind, "illegal");
  assert.match(empty.feedback, /one of your own pieces/);

  const opponentPiece = attemptMove(exercise, start, "e2", "e4");
  assert.equal(opponentPiece.kind, "illegal");
  assert.match(opponentPiece.feedback, /one of your own pieces/);

  const blocked = attemptMove(exercise, start, "a8", "a5");
  assert.equal(blocked.kind, "illegal");
  assert.match(blocked.feedback, /rook on a8 has no legal moves/);

  const badSquare = attemptMove(exercise, start, "g8", "g6");
  assert.equal(badSquare.kind, "illegal");
  assert.match(badSquare.feedback, /knight on g8 cannot move to g6/);

  for (const outcome of [empty, opponentPiece, blocked, badSquare]) {
    assert.equal(outcome.state, start);
    assert.equal(outcome.state.mistakes, 0);
  }

  // In check, only moves that answer the check are legal.
  const check = exerciseById("safe-king/open-file");
  const inCheck = attemptMove(check, startExercise(check), "g7", "g6");
  assert.equal(inCheck.kind, "illegal");
  assert.match(inCheck.feedback, /in check/);
});

test("hints escalate from an idea, to the piece, to the move, and never play the move for the learner", () => {
  const exercise = exerciseById("board-basics/claim");
  let state = startExercise(exercise);
  assert.equal(currentHint(exercise, state), null);

  state = requestHint(exercise, state);
  const first = currentHint(exercise, state);
  assert.equal(first.level, 1);
  assert.deepEqual(first.squares, []);
  assert.equal(first.revealed, false);

  state = requestHint(exercise, state);
  const second = currentHint(exercise, state);
  assert.equal(second.level, 2);
  assert.deepEqual(second.squares, ["e7"]);
  assert.notEqual(second.text, first.text);

  state = requestHint(exercise, state);
  const last = currentHint(exercise, state);
  assert.equal(last.level, last.maxLevel);
  assert.equal(last.revealed, true);
  assert.deepEqual(last.squares, ["e7", "e5"]);
  assert.match(last.text, /…e5/);

  // No more hints to give, and the exercise is still unsolved.
  assert.equal(requestHint(exercise, state), state);
  assert.equal(state.complete, false);
  assert.equal(state.stepIndex, 0);
  assert.equal(state.fen, exercise.fen);
  assert.equal(state.hintsUsed, 3);

  // Hints belong to one step: they reset once the move is found.
  const twoStep = exerciseById("board-basics/knights");
  let next = requestHint(twoStep, startExercise(twoStep));
  next = attemptMove(twoStep, next, "g8", "f6").state;
  assert.equal(next.hintLevel, 0);
  assert.equal(currentHint(twoStep, next), null);
});

test("an exercise completes only by playing its moves; the scripted opponent replies in between", () => {
  const exercise = exerciseById("safe-king/clear-and-castle");
  let state = startExercise(exercise);
  assert.equal(state.complete, false);

  const first = attemptMove(exercise, state, "f8", "c5");
  assert.equal(first.kind, "correct");
  assert.equal(first.move.label, "…Bc5");
  assert.ok(first.feedback.length > 10);
  state = first.state;
  assert.equal(state.complete, false);
  assert.deepEqual(state.lastMove, { from: "f8", to: "c5" });

  // The board does not accept learner moves while the opponent is to move.
  assert.equal(currentStep(exercise, state).actor, "opponent");
  assert.equal(attemptMove(exercise, state, "e8", "g8").kind, "ignored");

  const reply = playOpponentStep(exercise, state);
  assert.equal(reply.move.color, "w");
  assert.ok(reply.note.length > 10);
  state = reply.state;
  assert.equal(playOpponentStep(exercise, state), null, "the opponent only moves on its own step");

  const castle = attemptMove(exercise, state, "e8", "g8");
  assert.equal(castle.kind, "correct");
  assert.equal(castle.move.san, "O-O");
  assert.equal(castle.state.complete, true);
  assert.equal(currentStep(exercise, castle.state), null);
  assert.equal(attemptMove(exercise, castle.state, "d7", "d6").kind, "ignored");

  // Every exercise in the curriculum can be completed this way.
  for (const lesson of TUTORIAL_LESSONS) {
    for (const item of lesson.exercises) assert.equal(solve(item).complete, true, item.id);
  }
});

test("a lesson is awarded only after every one of its exercises was solved", () => {
  let progress = emptyTutorialProgress();
  const ids = FIRST_LESSON.exercises.map((exercise) => exercise.id);

  for (const id of ids.slice(0, -1)) {
    const result = recordExerciseSolved(progress, id);
    assert.equal(result.lessonCompleted, null);
    progress = result.progress;
    assert.equal(isLessonComplete(progress, FIRST_LESSON.id), false);
  }
  assert.equal(solvedExerciseCount(progress, FIRST_LESSON), ids.length - 1);
  assert.equal(completedLessonCount(progress), 0);

  // Things that are not solved exercises award nothing.
  for (const notAnExercise of [FIRST_LESSON.id, "board-basics/not-real", "", "rook-endings"]) {
    const result = recordExerciseSolved(progress, notAnExercise);
    assert.equal(result.lessonCompleted, null);
    assert.deepEqual(result.progress, progress);
  }

  // Solving the same exercise again changes nothing.
  assert.deepEqual(recordExerciseSolved(progress, ids[0]).progress, progress);

  const last = recordExerciseSolved(progress, ids.at(-1));
  assert.equal(last.lessonCompleted, FIRST_LESSON.id);
  assert.equal(isLessonComplete(last.progress, FIRST_LESSON.id), true);
  assert.equal(completedLessonCount(last.progress), 1);
  assert.equal(recordExerciseSolved(last.progress, ids.at(-1)).lessonCompleted, null, "awarded once");
});

test("progress persists on the device across reloads, for a guest and for an account", async () => {
  const storage = memoryStorage();
  const options = { storage, remote: null };
  const [first, second] = FIRST_LESSON.exercises;

  const saved = await saveExerciseSolved(options, null, first.id);
  assert.deepEqual(saved.progress.exercises, [first.id]);
  assert.equal(saved.synced, false);

  // A fresh load reads only what was stored.
  const reloaded = await loadTutorialProgress({ storage, remote: null }, null);
  assert.deepEqual(reloaded.progress, { lessons: [], exercises: [first.id] });

  await saveExerciseSolved(options, null, second.id);
  const again = await loadTutorialProgress({ storage, remote: null }, null);
  assert.deepEqual(again.progress.exercises, [first.id, second.id]);
  assert.ok(storage.items.has(tutorialStorageKey(TUTORIAL_GUEST_OWNER)));

  // Offline account: stored under the account, readable without a network.
  const offline = memoryStorage();
  const table = accountTable();
  table.failReads = true;
  for (const exercise of FIRST_LESSON.exercises) {
    const result = await saveExerciseSolved({ storage: offline, remote: table }, ALICE, exercise.id);
    assert.equal(result.synced, false);
  }
  const offlineReload = await loadTutorialProgress({ storage: offline, remote: table }, ALICE);
  assert.equal(isLessonComplete(offlineReload.progress, FIRST_LESSON.id), true);
  assert.equal(offlineReload.synced, false);
  assert.deepEqual(table.writes, [], "nothing is uploaded when the account could not be read");

  // Back online, the next load uploads what was earned offline.
  table.failReads = false;
  const online = await loadTutorialProgress({ storage: offline, remote: table }, ALICE);
  assert.equal(online.synced, true);
  assert.deepEqual(table.rows[ALICE].mobileAcademyComplete, [FIRST_LESSON.id]);
  assert.equal(table.rows[ALICE].academyExercises.length, FIRST_LESSON.exercises.length);
});

test("progress syncs through the account to another device and keeps other preferences intact", async () => {
  const table = accountTable({ [ALICE]: { feedback: { sound: false, haptics: true } } });
  const phone = memoryStorage();
  const exercise = FIRST_LESSON.exercises[0];

  const saved = await saveExerciseSolved({ storage: phone, remote: table }, ALICE, exercise.id);
  assert.equal(saved.synced, true);
  assert.deepEqual(table.rows[ALICE], {
    feedback: { sound: false, haptics: true },
    mobileAcademyComplete: [],
    academyExercises: [exercise.id],
  });

  // A second device with empty storage receives it.
  const browser = memoryStorage();
  const loaded = await loadTutorialProgress({ storage: browser, remote: table }, ALICE);
  assert.equal(loaded.synced, true);
  assert.deepEqual(loaded.progress.exercises, [exercise.id]);
  assert.ok(browser.items.has(tutorialStorageKey(ALICE)), "and caches it for offline use");

  // Progress from two devices is merged, never replaced.
  const other = FIRST_LESSON.exercises[1];
  await saveExerciseSolved({ storage: browser, remote: table }, ALICE, other.id);
  assert.deepEqual([...table.rows[ALICE].academyExercises].sort(), [exercise.id, other.id].sort());
  assert.deepEqual(table.rows[ALICE].feedback, { sound: false, haptics: true });

  // A rejected write is reported as not synced and retried by the next load.
  table.failWrites = true;
  const third = FIRST_LESSON.exercises[2];
  const rejected = await saveExerciseSolved({ storage: browser, remote: table }, ALICE, third.id);
  assert.equal(rejected.synced, false);
  assert.equal(rejected.lessonCompleted, FIRST_LESSON.id);
  table.failWrites = false;
  const retried = await loadTutorialProgress({ storage: browser, remote: table }, ALICE);
  assert.equal(retried.synced, true);
  assert.deepEqual(table.rows[ALICE].mobileAcademyComplete, [FIRST_LESSON.id]);
});

test("existing progress is preserved, and unattributed iOS 1.0 device progress never goes to an account", async () => {
  // iOS 1.0 kept one unscoped list of lesson ids on the device (it cannot say who made it)…
  const legacyKey = "academy-complete-v1";
  const storage = memoryStorage({ [legacyKey]: JSON.stringify(["board-basics"]) });
  // …and synced signed-in players' lesson ids to their account.
  const table = accountTable({ [ALICE]: { mobileAcademyComplete: ["safe-king"], feedback: { sound: true, haptics: false } } });

  const loaded = await loadTutorialProgress({ storage, remote: table, legacyKey }, ALICE);
  assert.equal(isLessonComplete(loaded.progress, "safe-king"), true, "account progress is kept");
  assert.equal(isLessonComplete(loaded.progress, "board-basics"), false, "device progress is not handed to whoever signs in");
  assert.equal(storage.items.has(legacyKey), false, "the old key is migrated once");
  assert.deepEqual(table.rows[ALICE].mobileAcademyComplete, ["safe-king"]);
  assert.deepEqual(table.rows[ALICE].feedback, { sound: true, haptics: false });

  // Solving a new exercise never removes an earlier completion.
  const next = await saveExerciseSolved({ storage, remote: table, legacyKey }, ALICE, "checks-captures/checks");
  assert.equal(isLessonComplete(next.progress, "safe-king"), true);
  assert.equal(isLessonComplete(next.progress, "checks-captures"), false);

  // The device's old progress stays visible to the signed-out guest.
  const guestView = await loadTutorialProgress({ storage, remote: table, legacyKey }, null);
  assert.equal(isLessonComplete(guestView.progress, "board-basics"), true);
  assert.equal(isLessonComplete(guestView.progress, "safe-king"), false);

  // A guest on iOS 1.0 keeps their lessons as well.
  const guestStorage = memoryStorage({ [legacyKey]: JSON.stringify(["rook-endings", 7, null]) });
  const guest = await loadTutorialProgress({ storage: guestStorage, remote: null, legacyKey }, null);
  assert.deepEqual(guest.progress.lessons, ["rook-endings"]);
});

test("accounts are isolated: one account's progress is never shown to a guest or another account", async () => {
  const device = memoryStorage();
  const table = accountTable();
  const options = { storage: device, remote: table };

  for (const exercise of FIRST_LESSON.exercises) await saveExerciseSolved(options, ALICE, exercise.id);
  assert.equal(isLessonComplete((await loadTutorialProgress(options, ALICE)).progress, FIRST_LESSON.id), true);

  // Alice signs out. The same device now shows a guest nothing.
  const guest = await loadTutorialProgress(options, null);
  assert.deepEqual(guest.progress, emptyTutorialProgress());

  // Bob signs in on the same device and sees nothing of Alice's, locally or on his account.
  const bob = await loadTutorialProgress(options, BOB);
  assert.deepEqual(bob.progress, emptyTutorialProgress());
  assert.equal(table.rows[BOB], undefined);
  assert.ok(table.writes.every((write) => write.userId === ALICE), "nothing was written to another account");

  // Bob's own work goes to Bob only.
  const bobExercise = TUTORIAL_LESSONS[1].exercises[0].id;
  await saveExerciseSolved(options, BOB, bobExercise);
  assert.deepEqual(table.rows[BOB].academyExercises, [bobExercise]);
  assert.equal(table.rows[ALICE].academyExercises.includes(bobExercise), false);

  // Alice signs back in and has exactly her own progress.
  const alice = await loadTutorialProgress(options, ALICE);
  assert.equal(isLessonComplete(alice.progress, FIRST_LESSON.id), true);
  assert.equal(alice.progress.exercises.includes(bobExercise), false);

  // Deleting Alice's account removes her progress from the device and leaves Bob's.
  await clearTutorialProgress(device, ALICE);
  assert.equal(device.items.has(tutorialStorageKey(ALICE)), false);
  assert.ok(device.items.has(tutorialStorageKey(BOB)));
});

test("guest progress moves to the first account that signs in, exactly once", async () => {
  const device = memoryStorage();
  const table = accountTable();
  const options = { storage: device, remote: table };
  const exercise = FIRST_LESSON.exercises[0].id;

  await saveExerciseSolved(options, null, exercise);

  const alice = await loadTutorialProgress(options, ALICE);
  assert.deepEqual(alice.progress.exercises, [exercise]);
  assert.deepEqual(table.rows[ALICE].academyExercises, [exercise]);
  assert.equal(device.items.has(tutorialStorageKey(TUTORIAL_GUEST_OWNER)), false);

  // The next account on this device does not inherit it.
  const bob = await loadTutorialProgress(options, BOB);
  assert.deepEqual(bob.progress, emptyTutorialProgress());
  const guest = await loadTutorialProgress(options, null);
  assert.deepEqual(guest.progress, emptyTutorialProgress());
});

test("simultaneous saves on one device are all kept, and the lesson is still awarded", async () => {
  const device = memoryStorage();
  const table = accountTable({ [ALICE]: { feedback: { sound: true, haptics: true }, academyExercises: ["from-website"] } });
  const options = { storage: device, remote: table };

  // Every exercise of the lesson is saved at the same moment, each starting from the same stored progress.
  const results = await Promise.all(FIRST_LESSON.exercises.map((exercise) => saveExerciseSolved(options, ALICE, exercise.id)));
  const ids = FIRST_LESSON.exercises.map((exercise) => exercise.id);

  const stored = JSON.parse(device.items.get(tutorialStorageKey(ALICE)));
  assert.deepEqual([...stored.exercises].sort(), [...ids, "from-website"].sort(), "no save overwrote another on the device");
  assert.deepEqual(stored.lessons, [FIRST_LESSON.id]);
  assert.equal(results.filter((result) => result.lessonCompleted === FIRST_LESSON.id).length, 1, "the lesson is awarded exactly once");
  assert.deepEqual([...table.rows[ALICE].academyExercises].sort(), [...ids, "from-website"].sort(), "and the account has all of them");
  assert.deepEqual(table.rows[ALICE].mobileAcademyComplete, [FIRST_LESSON.id]);
  assert.deepEqual(table.rows[ALICE].feedback, { sound: true, haptics: true }, "other preferences are untouched");
});

test("an exercise saved while a slow account request is in flight is not overwritten when it returns", async () => {
  const [first, second, third] = FIRST_LESSON.exercises.map((exercise) => exercise.id);
  const device = memoryStorage({ [tutorialStorageKey(ALICE)]: JSON.stringify({ lessons: [], exercises: [first] }) });
  const table = accountTable({ [ALICE]: { academyExercises: ["from-website"] } });

  // The app opens and starts reading the account on a slow connection…
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const slow = { ...table, async loadPreferences(userId) { await gate; return table.loadPreferences(userId); }, savePreferences: table.savePreferences };
  const loading = loadTutorialProgress({ storage: device, remote: slow }, ALICE);
  await new Promise((resolve) => setTimeout(resolve, 5));

  // …the learner solves two exercises meanwhile, and those saves cannot reach the account (connection drops).
  const offline = accountTable();
  offline.failReads = true;
  assert.equal((await saveExerciseSolved({ storage: device, remote: offline }, ALICE, second)).synced, false);
  assert.equal((await saveExerciseSolved({ storage: device, remote: offline }, ALICE, third)).synced, false);

  // The slow read finally returns with progress made on the website.
  release();
  const loaded = await loading;
  const expected = [first, second, third, "from-website"].sort();
  assert.deepEqual([...loaded.progress.exercises].sort(), expected);
  assert.deepEqual([...JSON.parse(device.items.get(tutorialStorageKey(ALICE))).exercises].sort(), expected, "the device kept the exercises solved during the load");
  assert.deepEqual([...table.rows[ALICE].academyExercises].sort(), expected, "and they were uploaded with the website's progress");
  assert.equal(loaded.synced, true);
});

test("website Academy runs the shared lessons on the existing board and syncs with the account", async () => {
  const guided = await source("src/components/GuidedLessons.tsx");
  const learn = await source("src/components/LearnChess.tsx");
  const app = await source("src/App.tsx");
  const store = await source("src/lib/academyTutorialStore.ts");
  const preferences = await source("src/lib/playerPreferences.ts");
  const auth = await source("src/components/AuthPanel.tsx");
  const board = await source("src/components/ChessBoard.tsx");

  // Reuses the existing board and the shared engine.
  assert.match(guided, /import \{ ChessBoard \} from "\.\/ChessBoard"/);
  assert.match(guided, /from "\.\.\/lib\/academyTutorialEngine"/);
  assert.match(guided, /attemptMove\(exercise, state, from, to\)/);
  assert.match(guided, /animatedMove=/);
  assert.match(guided, /hintSquares=/);
  assert.match(board, /companionMove/);

  // Completion is recorded from the solved exercise, never from a button.
  assert.match(guided, /if \(stage !== "practice" \|\| !state\.complete\) return;\s*solvedCallback\.current\(exercise\.id\);/);
  assert.equal(guided.match(/solvedCallback\.current\(/g).length, 1);
  assert.doesNotMatch(guided, /mark (lesson )?complete/i);

  // Signed-in progress is scoped to the account and synced.
  assert.match(learn, /<GuidedLessons userId=\{userId\} \/>/);
  assert.match(app, /<LearnChess[\s\S]*?userId=\{session\?\.user\.id\}/);
  assert.match(store, /loadTutorialProgress\(store\(\), userId\)/);
  assert.match(store, /saveExerciseSolved\(store\(\), userId, exerciseId\)/);
  assert.match(auth, /clearGuidedLessonProgress\(session\.user\.id\)/);

  // Preference writes merge with what the account has and stop when it cannot be read.
  assert.match(preferences, /if \(current === null\) return false;/);
  assert.match(preferences, /\{ \.\.\.current, \.\.\.changes \}/);
});

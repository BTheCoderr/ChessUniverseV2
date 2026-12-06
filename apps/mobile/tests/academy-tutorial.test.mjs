import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { TUTORIAL_BLACK_FIRST_FEN, TUTORIAL_LESSONS } from "../lib/academyTutorial.ts";
import {
  attemptMove,
  buildDemoFrames,
  currentHint,
  currentStep,
  exercisePlayerColor,
  playOpponentStep,
  requestHint,
  startExercise,
  validateTutorialLessons,
} from "../lib/academyTutorialEngine.ts";
import {
  emptyTutorialProgress,
  isLessonComplete,
  loadTutorialProgress,
  recordExerciseSolved,
  saveExerciseSolved,
  tutorialStorageKey,
} from "../lib/academyTutorialProgress.ts";
import { squareAccessibilityLabel } from "../lib/boardA11y.ts";
import { BLACK_FIRST_FEN } from "../lib/replayStart.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repo = path.resolve(root, "../..");
const read = (file) => readFileSync(path.join(root, file), "utf8");

function memoryStorage(initial = {}) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    async getItem(key) { return items.has(key) ? items.get(key) : null; },
    async setItem(key, value) { items.set(key, value); },
    async removeItem(key) { items.delete(key); },
  };
}

function accountTable(rows = {}) {
  const table = {
    rows: structuredClone(rows),
    writes: [],
    failReads: false,
    async loadPreferences(userId) { return table.failReads ? null : structuredClone(table.rows[userId] ?? {}); },
    async savePreferences(userId, preferences) {
      table.writes.push(userId);
      table.rows[userId] = structuredClone(preferences);
      return true;
    },
  };
  return table;
}

const ALICE = "11111111-1111-4111-8111-111111111111";
const BOB = "22222222-2222-4222-8222-222222222222";
const LESSON = TUTORIAL_LESSONS[0];

test("native Academy lessons are generated from the website's and have not drifted", () => {
  for (const file of ["academyTutorial.ts", "academyTutorialEngine.ts", "academyTutorialProgress.ts"]) {
    const generated = read(`lib/${file}`);
    const shared = readFileSync(path.join(repo, "src/lib", file), "utf8");
    assert.ok(generated.startsWith("/**\n * Generated from"), `${file} carries the generated banner`);
    assert.ok(generated.endsWith(shared), `${file} matches src/lib/${file}; run node scripts/sync-mobile-academy.mjs`);
  }
  assert.throws(() => read("lib/academy.ts"), "the reading-only lesson list is gone");
});

test("lessons are valid with the native chess engine and follow the Black-first rule", () => {
  assert.deepEqual(validateTutorialLessons(), []);
  assert.deepEqual(TUTORIAL_LESSONS.map((lesson) => lesson.id), ["board-basics", "safe-king", "checks-captures", "rook-endings"]);
  assert.equal(TUTORIAL_BLACK_FIRST_FEN, BLACK_FIRST_FEN, "lessons start from the same position as a Chess Universe game");

  for (const lesson of TUTORIAL_LESSONS) {
    assert.ok(lesson.objectives.length >= 2);
    assert.ok(lesson.exercises.length >= 2);
    const frames = buildDemoFrames(lesson.demo);
    assert.ok(frames.length >= 4);
    if (lesson.blackFirst) {
      assert.equal(lesson.demo.fen, BLACK_FIRST_FEN);
      assert.equal(frames[0].move.color, "b");
      for (const exercise of lesson.exercises) assert.equal(exercisePlayerColor(exercise), "b");
    }
  }
});

test("incorrect moves get contextual feedback and hints; only the right moves complete an exercise", () => {
  const exercise = LESSON.exercises[0];
  let state = startExercise(exercise);

  const wrong = attemptMove(exercise, state, "a7", "a6");
  assert.equal(wrong.kind, "wrong");
  assert.match(wrong.feedback, /…a6/);
  assert.equal(wrong.state.complete, false);
  assert.equal(wrong.state.fen, exercise.fen);

  const illegal = attemptMove(exercise, wrong.state, "g8", "g6");
  assert.equal(illegal.kind, "illegal");
  assert.match(illegal.feedback, /knight on g8 cannot move to g6/);

  state = requestHint(exercise, requestHint(exercise, wrong.state));
  assert.deepEqual(currentHint(exercise, state).squares, ["e7"]);
  assert.equal(state.complete, false);

  const correct = attemptMove(exercise, state, "e7", "e5");
  assert.equal(correct.kind, "correct");
  assert.equal(correct.state.complete, true);

  // Every exercise: each wrong move is explained, the model line completes it.
  for (const lesson of TUTORIAL_LESSONS) {
    for (const item of lesson.exercises) {
      let current = startExercise(item);
      while (!current.complete) {
        const step = currentStep(item, current);
        if (step.actor === "opponent") { current = playOpponentStep(item, current).state; continue; }
        const wrongMove = new Chess(current.fen).moves({ verbose: true }).find((move) => !step.accept.some((uci) => uci.startsWith(`${move.from}${move.to}`)));
        if (wrongMove) {
          const outcome = attemptMove(item, current, wrongMove.from, wrongMove.to);
          assert.equal(outcome.kind, "wrong", `${item.id}: ${wrongMove.san}`);
          assert.ok(outcome.feedback.length > 30);
          assert.equal(outcome.state.stepIndex, current.stepIndex);
        }
        const uci = step.accept[0];
        current = attemptMove(item, current, uci.slice(0, 2), uci.slice(2, 4)).state;
      }
    }
  }
});

test("lesson completion comes from solved exercises, persists on the device and syncs to the account", async () => {
  let progress = emptyTutorialProgress();
  for (const exercise of LESSON.exercises.slice(0, -1)) progress = recordExerciseSolved(progress, exercise.id).progress;
  assert.equal(isLessonComplete(progress, LESSON.id), false);
  assert.equal(recordExerciseSolved(progress, LESSON.id).progress.lessons.length, 0, "a lesson id is not a solved exercise");
  assert.equal(recordExerciseSolved(progress, LESSON.exercises.at(-1).id).lessonCompleted, LESSON.id);

  const device = memoryStorage();
  const table = accountTable({ [ALICE]: { feedback: { sound: false, haptics: false } } });
  const options = { storage: device, remote: table, legacyKey: "academy-complete-v1" };
  for (const exercise of LESSON.exercises) await saveExerciseSolved(options, ALICE, exercise.id);

  const reloaded = await loadTutorialProgress(options, ALICE);
  assert.equal(isLessonComplete(reloaded.progress, LESSON.id), true);
  assert.equal(reloaded.synced, true);
  assert.deepEqual(table.rows[ALICE].mobileAcademyComplete, [LESSON.id]);
  assert.deepEqual(table.rows[ALICE].feedback, { sound: false, haptics: false }, "other preferences are kept");

  // Offline: still there, and nothing is uploaded blind.
  table.failReads = true;
  const writes = table.writes.length;
  const offline = await loadTutorialProgress(options, ALICE);
  assert.equal(isLessonComplete(offline.progress, LESSON.id), true);
  assert.equal(offline.synced, false);
  assert.equal(table.writes.length, writes);
});

test("progress from iOS 1.0 is kept (account) or stays with the guest (device), and accounts never see each other's progress", async () => {
  // 1.0 (4) stored one unscoped list of completed lesson ids.
  const device = memoryStorage({ "academy-complete-v1": JSON.stringify(["safe-king"]) });
  const table = accountTable({ [ALICE]: { mobileAcademyComplete: ["rook-endings"] } });
  const options = { storage: device, remote: table, legacyKey: "academy-complete-v1" };

  const alice = await loadTutorialProgress(options, ALICE);
  assert.deepEqual(alice.progress.lessons, ["rook-endings"], "unattributed device progress is not given to the first account");
  assert.equal(device.items.has("academy-complete-v1"), false);
  await saveExerciseSolved(options, ALICE, LESSON.exercises[0].id);

  // Sign out: the guest sees only the device's old progress, never Alice's. Another account: nothing.
  assert.deepEqual((await loadTutorialProgress(options, null)).progress, { lessons: ["safe-king"], exercises: [] });
  assert.deepEqual((await loadTutorialProgress(options, BOB)).progress, emptyTutorialProgress());
  assert.equal(table.rows[BOB], undefined);
  assert.ok(table.writes.every((userId) => userId === ALICE));

  // Alice still has everything when she returns.
  const back = await loadTutorialProgress(options, ALICE);
  assert.deepEqual(back.progress.lessons, ["rook-endings"]);
  assert.deepEqual(back.progress.exercises, [LESSON.exercises[0].id]);
  assert.ok(device.items.has(tutorialStorageKey(ALICE)));
});

test("Academy screen is interactive: board, demonstration, hints, and no manual completion", () => {
  const screen = read("app/(tabs)/academy.tsx");
  const board = read("components/PositionBoard.tsx");
  const sync = read("lib/progressSync.ts");
  const storage = read("lib/storage.ts");

  // The reading-card flow is gone.
  assert.doesNotMatch(screen, /Mark lesson complete/i);
  assert.doesNotMatch(screen, /lesson-complete-\$\{/);
  assert.doesNotMatch(screen, /saveAcademyProgress/);
  assert.doesNotMatch(sync, /saveAcademyProgress/);

  // Lessons run on the existing board with the shared engine.
  assert.match(screen, /import \{ PositionBoard, type BoardAnimation \} from "@\/components\/PositionBoard"/);
  assert.match(screen, /attemptMove\(exercise, state, from, to\)/);
  assert.match(screen, /onAttempt=\{handleAttempt\}/);
  assert.match(screen, /buildDemoFrames\(lesson\.demo\)/);
  assert.match(screen, /requestHint\(exercise, current\)/);
  assert.match(screen, /LEARNING OBJECTIVES/);
  for (const id of ["demo-play", "demo-step", "lesson-start-practice", "lesson-hint", "lesson-restart", "lesson-next", "lesson-finish"]) {
    assert.match(screen, new RegExp(`testID="${id}"`), `${id} is reachable by UI tests`);
  }

  // Completion is recorded in exactly one place: after the exercise was solved on the board.
  assert.match(screen, /if \(stage !== "practice" \|\| !state\.complete\) return;\s*solved\.current\(exercise\.id\);/);
  assert.equal(screen.match(/solved\.current\(/g).length, 1);
  assert.equal(screen.match(/recordAcademyExercise\(/g).length, 1);

  // Progress is owned by the signed-in account and reloaded when it changes.
  assert.match(screen, /setProgress\(emptyTutorialProgress\(\)\);/);
  assert.match(screen, /\}, \[userId\]\);/);
  assert.match(screen, /if \(owner\.current !== solvedFor\) return;/);
  assert.match(sync, /loadTutorialProgress\(academyStore\(\),session\?\.user\.id\?\?null\)/);
  assert.match(sync, /saveExerciseSolved\(academyStore\(\),session\?\.user\.id\?\?null,exerciseId\)/);
  assert.match(sync, /LEGACY_ACADEMY_KEY="academy-complete-v1"/);
  assert.match(sync, /storage:prefixedStorage/);
  // Account deletion clears every app key, including Academy buckets.
  assert.match(storage, /prefixedStorage[\s\S]*`\$\{PREFIX\}\$\{key\}`/);
  assert.match(storage, /keys\.filter\(\(key\) => key\.startsWith\(PREFIX\)\)/);

  // The board supports lessons without changing puzzles.
  assert.match(board, /onAttempt\?: \(from: Square, to: Square\) => void/);
  assert.match(board, /orientation\?: "w" \| "b"/);
  assert.match(board, /useNativeDriver: true/);
  assert.match(board, /reduceMotion \? 0 : 420/);
  assert.equal(squareAccessibilityLabel("e7", { color: "b", type: "p" }, { hint: true }), "e7, Black pawn, hint");
  assert.match(read("app/(tabs)/puzzles.tsx"), /key=\{`\$\{puzzle\.id\}:\$\{replayKey\}`\}/);
});

test("simulator QA plays a lesson to completion instead of tapping a complete button", () => {
  const flow = read(".maestro/flows/05-academy.yaml");
  assert.doesNotMatch(flow, /lesson-complete-/);
  assert.match(flow, /NOT QUITE/);
  assert.match(flow, /NOT A LEGAL MOVE/);
  assert.match(flow, /lesson-hint/);
  assert.match(flow, /LESSON COMPLETE/);
  assert.match(flow, /takeScreenshot: 05-academy-lesson/);

  // The moves in the flow are the lesson's real solution.
  const [claim, knights, boardCheck] = LESSON.exercises;
  assert.ok(claim.steps[0].accept.includes("e7e5"));
  assert.equal(attemptMove(claim, startExercise(claim), "a7", "a6").kind, "wrong");
  assert.ok(knights.steps[0].accept.includes("g8f6"));
  assert.ok(knights.steps.at(-1).accept.includes("b8c6"));
  assert.ok(boardCheck.steps[0].accept.includes("f8b4"));
  assert.equal(boardCheck.steps.length, 1);
  assert.equal(buildDemoFrames(LESSON.demo).length, 7);
  assert.equal(buildDemoFrames(LESSON.demo)[0].move.label, "…e5");
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { WEB_PUZZLES } from "../lib/puzzleData.ts";
import { nextUnsolvedIndex } from "../lib/puzzleOrder.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the native catalog is the 31 website puzzles plus the back-rank exercise", () => {
  assert.equal(WEB_PUZZLES.length, 31);
  const ids = new Set(WEB_PUZZLES.map((puzzle) => puzzle.id));
  assert.equal(ids.size, 31);
  const native = read("lib/puzzles.ts");
  assert.match(native, /\.\.\.WEB_PUZZLES\.map/);
  assert.match(native, /id: "back-rank"/);
  assert.doesNotMatch(native, /ids\.has\("back-rank"\)/);
});

test("next puzzle moves to the next unsolved puzzle and stops when the set is complete", () => {
  const ids = ["a", "b", "c", "d"];
  assert.equal(nextUnsolvedIndex(ids, new Set(), 0), 1);
  assert.equal(nextUnsolvedIndex(ids, new Set(["b"]), 0), 2);
  assert.equal(nextUnsolvedIndex(ids, new Set(["b", "c"]), 0, "a"), 3);
  assert.equal(nextUnsolvedIndex(ids, new Set(["a", "b", "c"]), 2, "d"), null);
  assert.equal(nextUnsolvedIndex(ids, new Set(["b", "c", "d"]), 0), null, "do not return the current puzzle");
  assert.equal(nextUnsolvedIndex(ids, new Set(ids), 1), null);
});

test("the main screens share one tab bar and keep their routes", () => {
  const tabs = read("app/(tabs)/_layout.tsx");
  for (const label of ["Universe", "Play", "Academy", "Puzzles", "Account"]) assert.match(tabs, new RegExp(`title: "${label}"`));
  assert.doesNotMatch(tabs, /unmountOnBlur:\s*true/);
  assert.match(read("app/(tabs)/index.tsx"), /route:"\/legends"/);
  assert.match(read("app/(tabs)/practice.tsx"), /edges=\{\["top","left","right"\]\}/);
});

test("simulator QA covers the 32 puzzle set, tabs, undo and guest progress", () => {
  const puzzles = read(".maestro/flows/04-puzzles.yaml");
  const catalog = read("lib/puzzleData.ts");
  for (const title of catalog.match(/"title": "([^"]+)"/g).map((line) => line.slice(10, -1))) {
    assert.match(puzzles, new RegExp(title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  assert.match(puzzles, /Back-rank finish/);
  assert.match(puzzles, /0\/32 solved/);
  assert.match(puzzles, /puzzle-replay/);
  assert.match(puzzles, /puzzle-skip/);
  assert.match(puzzles, /All 32 puzzles solved/);
  assert.match(read(".maestro/flows/10-tabs-and-safe-area.yaml"), /tab-play/);
  assert.match(read(".maestro/flows/10-tabs-and-safe-area.yaml"), /Move 1 of 7/);
  assert.match(read(".maestro/flows/11-undo-computer.yaml"), /practice-undo/);
  assert.match(read(".maestro/flows/11-undo-computer.yaml"), /assertNotVisible: "is thinking"/);
  assert.match(read(".maestro/flows/12-guest-progress.yaml"), /Close the Net, solved/);
  assert.match(read(".maestro/flows/12-guest-progress.yaml"), /Close the Net, unsolved/);
  assert.match(read(".maestro/flows/02-practice-vs-computer.yaml"), /e7, Black pawn/);
  assert.match(read(".maestro/optional/10-account-switch.yaml"), /QA_EMAIL_B/);
});

test("puzzle navigation does not wrap through completed puzzles", () => {
  const screen = read("app/(tabs)/puzzles.tsx");
  assert.match(screen, /nextUnsolvedIndex/);
  assert.doesNotMatch(screen, /%puzzles\.length/);
  assert.match(screen, /testID="puzzle-menu"/);
  assert.match(screen, /testID="puzzle-replay"/);
  assert.match(screen, /testID="puzzle-complete"/);
  assert.match(screen, /setLoading\(true\);setProgress\(\[\]\)/);
  assert.match(screen, /recordPuzzleSolved\(session,puzzle\.id\)/);
  assert.match(screen, /setFeedback\(null\);setShowHint\(false\)/);
  assert.match(screen, /\},\[index\]\)/);
  assert.doesNotMatch(screen, /\[index,puzzle\.id,progress\]/);
  assert.match(screen, /key=\{`\$\{puzzle\.id\}:\$\{replayKey\}`\}/);
});

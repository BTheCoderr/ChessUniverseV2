import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { movesAfterUndo } from "../lib/practiceRules.ts";

// Pure checks: no chess.js needed. Full games live in practice-games.test.mjs.
const m = (color, from = "a1", to = "a2") => ({ color, from, to });
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("vs Computer: undo after the computer replied takes back both moves", () => {
  const history = [m("b"), m("w"), m("b"), m("w")];
  assert.deepEqual(movesAfterUndo(history, "ai"), history.slice(0, 2));
});

test("vs Computer: undo when the player's own move ended the game takes back one move, so the player is to move", () => {
  // The TestFlight bug: a draw on Black's move, then Undo removed two plies and left White
  // (the computer) to move with nothing scheduled.
  const history = [m("b"), m("w"), m("b")];
  const kept = movesAfterUndo(history, "ai");
  assert.deepEqual(kept, history.slice(0, 2));
  assert.equal(kept.at(-1).color, "w", "after undo the last move is the computer's, so Black is to move");
});

test("vs Computer: undo while the computer is thinking takes back the player's move", () => {
  assert.deepEqual(movesAfterUndo([m("b")], "ai"), []);
});

test("repeated undo walks back to the start and then stops", () => {
  let history = [m("b"), m("w"), m("b"), m("w"), m("b")];
  const lengths = [];
  for (;;) {
    const kept = movesAfterUndo(history, "ai");
    if (!kept) break;
    history = kept;
    lengths.push(history.length);
  }
  assert.deepEqual(lengths, [4, 2, 0]);
  assert.equal(movesAfterUndo([], "ai"), null);
  assert.equal(movesAfterUndo([], "local"), null);
});

test("two players: undo takes back exactly one move", () => {
  const history = [m("b"), m("w"), m("b")];
  assert.deepEqual(movesAfterUndo(history, "local"), history.slice(0, 2));
});

test("undo keeps promotion choices so the replay rebuilds the same position", () => {
  const history = [m("b"), { color: "w", from: "b7", to: "b8", promotion: "n" }, m("b")];
  assert.equal(movesAfterUndo(history, "ai")[1].promotion, "n");
});

test("Practice schedules the computer from state, so it resumes after undo, and cancels stale moves", () => {
  const source = read("components/PracticeGame.tsx");
  assert.doesNotMatch(source, /playAi\(/, "the computer must not be started only from the player's tap");
  assert.match(source, /computerShouldMove\(game,mode,result,false\)/);
  assert.match(source, /return\(\)=>\{clearTimeout\(id\)/, "a pending computer move is cancelled when the position changes");
  assert.match(source, /movesAfterUndo\(game\.history\(\{verbose:true\}\),mode\)/);
  assert.match(source, /setPromotion\(null\);setGame\(replayUniverseMoves\(keep\)\)/, "undo also closes an open promotion picker");
  assert.match(source, /resultLabel\(result\)/, "draws say why (stalemate, repetition, material, 50-move)");
});

test("every board and the promotion picker use the same SVG piece set, never Unicode glyphs", () => {
  const glyphs = /[♔-♟]/;
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(new URL(`../${dir}`, import.meta.url))) {
      const rel = join(dir, name);
      if (statSync(new URL(`../${rel}`, import.meta.url)).isDirectory()) walk(rel);
      else if (/\.tsx?$/.test(name) && name !== "chessPieceArtwork.ts") files.push(rel);
    }
  };
  ["app", "components", "lib"].forEach(walk);
  for (const file of files) assert.doesNotMatch(read(file), glyphs, `${file} renders a Unicode chess glyph`);
  const practice = read("components/PracticeGame.tsx");
  const promo = practice.slice(practice.indexOf("Promote pawn"));
  assert.match(promo, /<ChessPiece/, "promotion choices render the board's own pieces");
});

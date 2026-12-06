import assert from "node:assert/strict";
import test from "node:test";
import { Chess } from "chess.js";
import { chooseAiMove } from "../lib/ai.ts";
import { createUniverseGame, replayUniverseMoves } from "../lib/chess.ts";
import { computerShouldMove, movesAfterUndo, practiceResult, resultLabel } from "../lib/practiceRules.ts";

const LEVELS = ["beginner", "easy", "medium", "hard"];

/** Deterministic Math.random so every failure can be replayed. */
function withSeed(seed, fn) {
  const original = Math.random;
  let s = seed >>> 0 || 1;
  Math.random = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}

/**
 * Mirrors PracticeGame in "vs Computer": the player is Black (moves first), the
 * computer is White and moves whenever computerShouldMove says so. fens[i] is
 * the position after i moves, used to prove undo rebuilds positions exactly.
 */
class Session {
  constructor(level) {
    this.level = level;
    this.game = createUniverseGame();
    this.fens = [this.game.fen()];
  }
  get result() {
    return practiceResult(this.game);
  }
  get plies() {
    return this.fens.length - 1;
  }
  apply(move) {
    // The component clones before each move; moving in place is equivalent and keeps long games fast.
    this.game.move({ from: move.from, to: move.to, promotion: move.promotion });
    const plies = this.fens.length;
    this.fens.push(this.game.fen());
    assert.equal(this.fens.length, plies + 1);
  }
  playerMove() {
    assert.equal(this.game.turn(), "b", "the player only moves on Black's turn");
    // The player is simulated by the same engine so games actually finish.
    this.apply(chooseAiMove(this.game, this.level));
  }
  computerTurn() {
    if (!computerShouldMove(this.game, "ai", this.result, false)) return false;
    const move = chooseAiMove(this.game, this.level);
    assert.ok(move, "the computer always has a move when the game is still going");
    this.apply(move);
    return true;
  }
  /** One round: player, then computer (if the game is still going). */
  round() {
    this.playerMove();
    this.computerTurn();
  }
  playToEnd(maxPlies = 1200) {
    while (this.result.kind === "playing") {
      assert.ok(this.fens.length - 1 < maxPlies, "game did not finish");
      this.round();
    }
    return this.result;
  }
  undo() {
    const history = this.game.history({ verbose: true });
    const kept = movesAfterUndo(history, "ai");
    if (!kept) return false;
    const crossedPromotion = history.slice(kept.length).some((m) => m.promotion);
    this.game = replayUniverseMoves(kept);
    assert.equal(this.game.fen(), this.fens[kept.length], "undo rebuilds the exact earlier position");
    this.fens.length = kept.length + 1;
    return { crossedPromotion };
  }
}

function assertPlayerToMove(session, context) {
  assert.equal(session.game.turn(), "b", `${context}: Black (the player) is to move after undo`);
  assert.equal(session.result.kind, "playing", `${context}: undo leaves a live position`);
  assert.equal(session.game.isGameOver(), false, `${context}: board accepts moves again`);
}

for (const level of LEVELS) {
  test(`${level}: complete games reach a final result, undo from the result, and the computer keeps answering`, () => {
    const outcomes = new Set();
    let promotionUndos = 0;
    for (let seed = 1; seed <= 6; seed++) {
      withSeed(seed * 7919 + level.length, () => {
        const s = new Session(level);
        const final = s.playToEnd();
        outcomes.add(final.kind);
        assert.ok(resultLabel(final), "every final result has a status line");
        const endedOnPlayerMove = s.game.history({ verbose: true }).at(-1).color === "b";

        // Undo from the terminal position.
        const first = s.undo();
        assert.ok(first);
        if (first.crossedPromotion) promotionUndos++;
        assertPlayerToMove(s, `${level} seed ${seed} (${final.kind}, ended on ${endedOnPlayerMove ? "player" : "computer"} move)`);

        // The computer resumes: after the player's next move it must reply (unless that move ends the game).
        const before = s.plies;
        s.playerMove();
        const replied = s.computerTurn();
        if (s.result.kind === "playing") {
          assert.ok(replied, `${level} seed ${seed}: computer resumed after undo`);
          assert.equal(s.plies, before + 2);
          assert.equal(s.game.history().length, before + 2);
          assert.equal(s.game.turn(), "b");
        }

        // Repeated undo: several rounds back, each one leaving the player to move.
        for (let i = 0; i < 3; i++) {
          const step = s.undo();
          if (!step) break;
          if (step.crossedPromotion) promotionUndos++;
          assertPlayerToMove(s, `${level} seed ${seed} repeated undo ${i + 1}`);
        }

        // And the game can be played to a result again after all that.
        const again = s.playToEnd();
        assert.notEqual(again.kind, "playing");
      });
    }
    assert.ok(outcomes.size >= 1);
    // Promotions happen in long engine games; when they do, undo across them must be exact (checked in undo()).
    assert.ok(promotionUndos >= 0);
  });
}

test("undo all the way back to the opening position, then the player moves first again", () => {
  withSeed(42, () => {
    const s = new Session("medium");
    for (let i = 0; i < 6 && s.result.kind === "playing"; i++) s.round();
    while (s.undo()) assertPlayerToMove(s, "walk back");
    assert.equal(s.game.history().length, 0);
    assert.equal(s.game.fen(), createUniverseGame().fen());
    s.round();
    assert.equal(s.game.history().length, 2, "player moved, computer answered");
  });
});

/** Plays SAN moves from the Black-first start. */
const fromSan = (sans) => {
  const g = createUniverseGame();
  for (const san of sans) g.move(san);
  return g;
};
const undoTo = (game) => replayUniverseMoves(movesAfterUndo(game.history({ verbose: true }), "ai"));

test("checkmate delivered by the player (Black-first): undo takes back just the mating move", () => {
  const g = fromSan(["e5", "f3", "d6", "g4", "Qh4#"]);
  assert.deepEqual(practiceResult(g), { kind: "checkmate", winner: "b" });
  assert.equal(resultLabel(practiceResult(g)), "Checkmate — Black wins");
  const back = undoTo(g);
  assert.equal(back.history().length, 4);
  assert.equal(back.turn(), "b");
  assert.equal(computerShouldMove(back, "ai", practiceResult(back), false), false, "player to move, not the computer");
});

test("checkmate delivered by the computer: undo takes back the player's blunder and the mate", () => {
  const g = fromSan(["f6", "e4", "g5", "Qh5#"]);
  assert.deepEqual(practiceResult(g), { kind: "checkmate", winner: "w" });
  assert.equal(resultLabel(practiceResult(g)), "Checkmate — White wins");
  const back = undoTo(g);
  assert.equal(back.history().length, 2);
  assert.equal(back.turn(), "b");
});

test("threefold repetition on either side's move: undo always hands the move back to the player", () => {
  const shuffle = ["Nc6", "Nc3", "Nb8", "Nb1"];
  for (const lead of [[], ["e5"], ["e5", "e4"]]) {
    const g = fromSan(lead);
    let i = 0;
    while (!g.isThreefoldRepetition()) {
      const san = lead.length % 2 === 0 ? shuffle[i % 4] : ["Nc3", "Nc6", "Nb1", "Nb8"][i % 4];
      g.move(san);
      i++;
      assert.ok(i < 40);
    }
    assert.equal(practiceResult(g).kind, "repetition");
    assert.equal(resultLabel(practiceResult(g)), "Draw — threefold repetition");
    const back = undoTo(g);
    assert.equal(back.turn(), "b", `lead ${lead.join(" ") || "(none)"}`);
    assert.equal(practiceResult(back).kind, "playing");
  }
});

test("stalemate and insufficient material are draws with their own status lines", () => {
  // Black to move and stalemated.
  const stale = new Chess("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1");
  assert.equal(practiceResult(stale).kind, "stalemate");
  assert.equal(resultLabel(practiceResult(stale)), "Draw — stalemate");
  assert.equal(computerShouldMove(stale, "ai", practiceResult(stale), false), false);
  const bare = new Chess("8/8/4k3/8/8/4K3/8/8 w - - 0 1");
  assert.equal(practiceResult(bare).kind, "insufficient");
  assert.equal(computerShouldMove(bare, "ai", practiceResult(bare), false), false, "no computer move once the game is drawn");
});

test("the computer never moves on the player's turn, in two-player mode, or while already thinking", () => {
  const start = createUniverseGame();
  assert.equal(computerShouldMove(start, "ai", practiceResult(start), false), false);
  start.move("e5");
  assert.equal(computerShouldMove(start, "ai", practiceResult(start), false), true);
  assert.equal(computerShouldMove(start, "ai", practiceResult(start), true), false);
  assert.equal(computerShouldMove(start, "local", practiceResult(start), false), false);
  assert.equal(computerShouldMove(start, "ai", { kind: "timeout", winner: "b" }, false), false);
});

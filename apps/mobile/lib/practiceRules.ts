import type { Chess, Color, Move } from "chess.js";

/**
 * Practice-mode rules kept free of React so they can be tested with full games.
 * Chess Universe is Black-first: in "vs Computer" the player is Black and the
 * computer is White.
 */
export const PLAYER_COLOR: Color = "b";
export const COMPUTER_COLOR: Color = "w";

type HistoryMove = Pick<Move, "from" | "to" | "promotion" | "color">;

/**
 * Moves to keep after "Undo round".
 * - Two players: take back exactly one move.
 * - vs Computer: take back the player's most recent move and everything after
 *   it (the computer's reply, if it made one). The result is always a position
 *   where the player is to move, including when the game had just ended on the
 *   player's own move (stalemate, repetition, checkmate) and the computer never
 *   replied. Returns null when there is nothing to undo.
 */
export function movesAfterUndo<T extends HistoryMove>(history: readonly T[], mode: "ai" | "local"): T[] | null {
  if (!history.length) return null;
  if (mode === "local") return history.slice(0, -1);
  let lastPlayerMove = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].color === PLAYER_COLOR) {
      lastPlayerMove = i;
      break;
    }
  }
  if (lastPlayerMove < 0) return null;
  return history.slice(0, lastPlayerMove);
}

export type PracticeResult =
  | { kind: "playing" }
  | { kind: "checkmate"; winner: Color }
  | { kind: "stalemate" }
  | { kind: "repetition" }
  | { kind: "insufficient" }
  | { kind: "fifty-move" }
  | { kind: "timeout"; winner: Color };

export function practiceResult(game: Chess, clocks?: { white: number; black: number; timed: boolean }): PracticeResult {
  if (clocks?.timed && clocks.white === 0) return { kind: "timeout", winner: "b" };
  if (clocks?.timed && clocks.black === 0) return { kind: "timeout", winner: "w" };
  if (game.isCheckmate()) return { kind: "checkmate", winner: game.turn() === "w" ? "b" : "w" };
  if (game.isStalemate()) return { kind: "stalemate" };
  if (game.isThreefoldRepetition()) return { kind: "repetition" };
  if (game.isInsufficientMaterial()) return { kind: "insufficient" };
  if (game.isDraw()) return { kind: "fifty-move" };
  return { kind: "playing" };
}

export function resultLabel(result: PracticeResult): string | null {
  switch (result.kind) {
    case "checkmate":
      return `Checkmate — ${result.winner === "w" ? "White" : "Black"} wins`;
    case "timeout":
      return `Time — ${result.winner === "w" ? "White" : "Black"} wins`;
    case "stalemate":
      return "Draw — stalemate";
    case "repetition":
      return "Draw — threefold repetition";
    case "insufficient":
      return "Draw — not enough material to mate";
    case "fifty-move":
      return "Draw — 50-move rule";
    default:
      return null;
  }
}

/** The computer should move now (used by the scheduling effect, so it resumes after undo). */
export function computerShouldMove(game: Chess, mode: "ai" | "local", result: PracticeResult, thinking: boolean) {
  return mode === "ai" && !thinking && result.kind === "playing" && game.turn() === COMPUTER_COLOR;
}

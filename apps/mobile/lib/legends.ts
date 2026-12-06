import { Chess, type Color, type Move, type Square } from "chess.js";
import type { FamousGame } from "@/lib/famousGameData";

/** Historical games use normal White-first chess (not the Universe Black-first rule). */
export function legendHistory(game: Pick<FamousGame, "pgn">): Move[] {
  const parsed = new Chess();
  parsed.loadPgn(game.pgn);
  return parsed.history({ verbose: true });
}

export function legendPosition(history: readonly Move[], ply: number): Chess {
  const board = new Chess();
  const capped = Math.max(0, Math.min(ply, history.length));
  for (const move of history.slice(0, capped)) board.move({ from: move.from, to: move.to, promotion: move.promotion });
  return board;
}

/** The side whose famous move the player must find (and plays in "Play the game"). */
export function heroColor(game: Pick<FamousGame, "criticalPly">): Color {
  return game.criticalPly % 2 === 0 ? "w" : "b";
}

export function sameMove(move: Pick<Move, "from" | "to" | "promotion"> | undefined, from: Square, to: Square, promotion?: string) {
  if (!move) return false;
  // Promotion only matters when the historical move promoted and a piece was chosen.
  return move.from === from && move.to === to && (!move.promotion || !promotion || move.promotion === promotion);
}

/** Promotion piece to use when the player taps from→to for the expected historical move. */
export function promotionFor(expected: Pick<Move, "from" | "to" | "promotion"> | undefined, from: Square, to: Square) {
  if (expected && expected.from === from && expected.to === to) return expected.promotion;
  return undefined;
}

export type FullGameStep =
  | { kind: "correct"; nextPly: number; reply?: Move; finished: boolean }
  | { kind: "off-script"; expected: Move }
  | { kind: "illegal" };

/**
 * "Play the full game": the player makes every move for the hero's side.
 * A correct move advances one ply and the opponent's historical reply is
 * returned so the screen can animate it.
 */
export function playFullGameMove(history: readonly Move[], ply: number, from: Square, to: Square): FullGameStep {
  const expected = history[ply];
  if (!expected) return { kind: "illegal" };
  const board = legendPosition(history, ply);
  const legal = board.moves({ square: from, verbose: true }).some((m) => m.to === to);
  if (!legal) return { kind: "illegal" };
  if (!sameMove(expected, from, to, promotionFor(expected, from, to))) return { kind: "off-script", expected };
  const reply = history[ply + 1];
  const nextPly = reply ? ply + 2 : ply + 1;
  return { kind: "correct", nextPly, reply, finished: nextPly >= history.length };
}

/** Moves the hero makes in the full game (for progress text). */
export function heroMoveCount(history: readonly Move[], hero: Color) {
  return history.filter((m) => m.color === hero).length;
}

export function firstHeroPly(history: readonly Move[], hero: Color) {
  return history.findIndex((m) => m.color === hero);
}

export type RewriteResult = "win" | "loss" | "draw" | null;

export function rewriteResult(board: Chess, hero: Color): RewriteResult {
  if (board.isCheckmate()) return board.turn() === hero ? "loss" : "win";
  if (board.isDraw() || board.isStalemate() || board.isThreefoldRepetition() || board.isInsufficientMaterial()) return "draw";
  return null;
}

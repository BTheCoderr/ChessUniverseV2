import { Chess } from "chess.js";

export { FAMOUS_GAMES, FAMOUS_GAME_IDS, type FamousGame } from "./famousGameData.ts";
import type { FamousGame } from "./famousGameData.ts";

export function famousGameHistory(game: FamousGame) {
  const parsed = new Chess();
  parsed.loadPgn(game.pgn);
  return parsed.history({ verbose: true });
}

export function famousPosition(game: FamousGame, ply: number) {
  const replay = new Chess();
  const history = famousGameHistory(game);
  const capped = Math.max(0, Math.min(ply, history.length));

  for (const move of history.slice(0, capped)) {
    replay.move({
      from: move.from,
      to: move.to,
      ...(move.promotion ? { promotion: move.promotion } : {}),
    });
  }

  return replay;
}

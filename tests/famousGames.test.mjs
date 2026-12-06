import test from "node:test";
import assert from "node:assert/strict";
import { FAMOUS_GAMES, famousGameHistory, famousPosition } from "../src/lib/famousGames.ts";

function normalize(san) {
  return san.replace(/[+#]/g, "");
}

test("all curated historical games parse and reach their recorded finish", () => {
  assert.equal(FAMOUS_GAMES.length, 10);
  assert.equal(new Set(FAMOUS_GAMES.map((game) => game.id)).size, FAMOUS_GAMES.length, "unique ids");

  for (const game of FAMOUS_GAMES) {
    const history = famousGameHistory(game);
    assert.ok(history.length > game.criticalPly, `${game.title} has a critical move`);
    const finalPosition = famousPosition(game, history.length);
    if (game.ending === "checkmate") {
      assert.equal(finalPosition.isCheckmate(), true, `${game.title} ends in checkmate`);
    } else {
      assert.equal(finalPosition.isGameOver(), false, `${game.title} ended by resignation, not on the board`);
    }
    const lastSan = history[history.length - 1].san;
    assert.equal(lastSan.endsWith("#"), game.ending === "checkmate", `${game.title} ending matches the score`);
  }
});

test("each Rewrite History scenario begins immediately before the famous move", () => {
  for (const game of FAMOUS_GAMES) {
    const history = famousGameHistory(game);
    const historical = history[game.criticalPly];
    assert.ok(historical, `${game.title} historical move exists`);
    assert.equal(
      normalize(historical.san),
      normalize(game.historicalMove),
      `${game.title} critical move is pinned to the verified score`
    );

    const before = famousPosition(game, game.criticalPly);
    assert.equal(before.turn(), historical.color);
  }
});

test("historical replay uses normal White-first chess rather than Universe turn order", () => {
  for (const game of FAMOUS_GAMES) {
    const start = famousPosition(game, 0);
    assert.equal(start.turn(), "w");
  }
});

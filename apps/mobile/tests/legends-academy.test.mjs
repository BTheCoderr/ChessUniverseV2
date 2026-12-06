import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Chess } from "chess.js";
import { famousGames } from "../lib/famousGameData.ts";
import { academyPositions } from "../lib/academyPositions.ts";
import { WEB_PUZZLES } from "../lib/puzzleData.ts";
import { firstHeroPly, heroColor, legendHistory, legendPosition, playFullGameMove, rewriteResult, sameMove } from "../lib/legends.ts";
import { awardLegendMedal, medalCount, mergeLegends, normalizeLegends } from "../lib/legendsMerge.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const strip = (san) => san.replace(/[+#]/g, "");

test("ten legendary games parse, and every famous move sits exactly at its critical ply", () => {
  assert.equal(famousGames.length, 10);
  assert.equal(new Set(famousGames.map((g) => g.id)).size, 10);
  for (const game of famousGames) {
    const history = legendHistory(game);
    const move = history[game.criticalPly];
    assert.ok(move, `${game.id}: critical move exists`);
    assert.equal(strip(move.san), strip(game.historicalMove), `${game.id}: ${move.san} vs ${game.historicalMove}`);
    assert.equal(move.color, heroColor(game), `${game.id}: hero side`);
    const end = legendPosition(history, history.length);
    assert.equal(end.isCheckmate(), game.ending === "checkmate", `${game.id}: ending`);
    assert.equal(legendPosition(history, 0).turn(), "w", "historical games are White-first");
  }
});

test("Find the Move accepts only the historical move", () => {
  for (const game of famousGames) {
    const history = legendHistory(game);
    const expected = history[game.criticalPly];
    assert.equal(sameMove(expected, expected.from, expected.to), true);
    const board = legendPosition(history, game.criticalPly);
    const other = board.moves({ verbose: true }).find((m) => m.from !== expected.from || m.to !== expected.to);
    if (other) assert.equal(sameMove(expected, other.from, other.to), false);
  }
});

test("Play the Game: correct moves advance with the opponent's reply; other legal moves are off-script", () => {
  for (const game of famousGames) {
    const history = legendHistory(game);
    const hero = heroColor(game);
    let ply = firstHeroPly(history, hero);
    assert.ok(ply >= 0);
    let steps = 0;
    while (ply < history.length) {
      const expected = history[ply];
      assert.equal(expected.color, hero, `${game.id}: hero to move at ply ${ply}`);
      const board = legendPosition(history, ply);
      const wrong = board.moves({ verbose: true }).find((m) => m.from !== expected.from || m.to !== expected.to);
      if (wrong) assert.equal(playFullGameMove(history, ply, wrong.from, wrong.to).kind, "off-script");
      const result = playFullGameMove(history, ply, expected.from, expected.to);
      assert.equal(result.kind, "correct", `${game.id}: ${expected.san}`);
      ply = result.nextPly;
      steps++;
    }
    assert.ok(steps > 0);
  }
});

test("vs Computer starts from the turning point and detects results", () => {
  const opera = famousGames.find((g) => g.id === "opera");
  const history = legendHistory(opera);
  const start = legendPosition(history, opera.criticalPly);
  assert.equal(start.turn(), "w");
  assert.equal(rewriteResult(start, "w"), null);
  assert.equal(rewriteResult(legendPosition(history, history.length), "w"), "win");
  assert.equal(rewriteResult(legendPosition(history, history.length), "b"), "loss");
});

test("legend medals merge without loss and match the website's progress shape", () => {
  const ids = famousGames.map((g) => g.id);
  const a = awardLegendMedal(normalizeLegends({}, ids), "opera", "replay");
  const b = awardLegendMedal(normalizeLegends({ opera: { attempts: 3 } }, ids), "opera", "rewrite");
  const merged = mergeLegends(a, { ...b, future: { replay: true } }, ids);
  assert.deepEqual(merged.opera, { replay: true, historical: false, rewrite: true, attempts: 3 });
  assert.equal(medalCount(merged, "opera"), 2);
  assert.ok(merged.future, "unknown games from a newer client are preserved");
  assert.equal(awardLegendMedal(merged, "opera", "replay"), merged, "awarding twice is a no-op");
});

test("Legends screen offers Replay, Find the Move, Play the Game and vs Computer, and syncs medals", () => {
  const screen = read("app/legends.tsx");
  for (const id of ["replay", "find", "play", "rewrite"]) assert.match(screen, new RegExp(`id: "${id}"`));
  assert.match(screen, /chooseAiMove\(next, "medium"\)/);
  assert.match(screen, /recordLegendMedal\(session, item\.id, medal\)/);
  assert.match(screen, /recordLegendAttempt\(session, item\.id\)/);
  assert.match(read("lib/legendsProgress.ts"), /legends_progress/);
});

test("Academy ships the website's interactive piece-decision positions", () => {
  assert.ok(academyPositions.length >= 6);
  for (const pos of academyPositions) {
    const board = new Chess(pos.fen);
    assert.equal(board.turn(), pos.orientation, `${pos.id}: side to move matches orientation`);
    const move = board.move({ from: pos.expectedMove.slice(0, 2), to: pos.expectedMove.slice(2, 4), promotion: pos.expectedMove[4] ?? "q" });
    assert.ok(move, `${pos.id}: expected move is legal`);
  }
  const screen = read("app/(tabs)/academy.tsx");
  assert.match(screen, /academyPositions\.map/);
  assert.match(screen, /orientation=\{pos\.orientation\}/);
});

test("new mate puzzles have exactly one mating move", () => {
  for (const p of WEB_PUZZLES.filter((x) => x.expectsMate)) {
    const board = new Chess(p.fen);
    const mates = new Set(
      board.moves({ verbose: true }).filter((m) => {
        const b = new Chess(p.fen);
        b.move(m);
        return b.isCheckmate();
      }).map((m) => m.from + m.to)
    );
    assert.ok(mates.has(p.solution.slice(0, 4)), `${p.id}: solution mates`);
    assert.equal(mates.size, 1, `${p.id}: only one mating move (found ${[...mates].join(", ")})`);
  }
  assert.ok(WEB_PUZZLES.length >= 30, "puzzle library expanded");
});

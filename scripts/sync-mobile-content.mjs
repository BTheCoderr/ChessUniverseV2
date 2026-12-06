#!/usr/bin/env node
/**
 * Keep native iOS content identical to the website's curated data:
 *   src/lib/famousGameData.ts  (FAMOUS_GAMES)      -> apps/mobile/lib/famousGameData.ts
 *   src/lib/academyLessons.ts  (ACADEMY_POSITIONS) -> apps/mobile/lib/academyPositions.ts
 *
 *   node scripts/sync-mobile-content.mjs          # regenerate
 *   node scripts/sync-mobile-content.mjs --check  # CI drift check
 * (Puzzles have their own script: scripts/sync-mobile-puzzles.mjs.)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function extractArray(file, marker) {
  const source = readFileSync(path.join(root, file), "utf8");
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`${marker} not found in ${file}`);
  const open = source.indexOf("[", start + marker.length - 1);
  const close = source.indexOf("\n];", open);
  if (close < 0) throw new Error(`Could not find the end of ${marker} in ${file}`);
  const literal = source.slice(open, close + 2);
  const codeOnly = literal.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""');
  if (/\b(?:function|import|require|new|await)\b|=>|\(/.test(codeOnly)) throw new Error(`${marker} in ${file} is no longer a plain data literal`);
  return Function(`"use strict"; return (${literal});`)();
}

const require = (obj, keys, label) => {
  for (const key of keys) if (obj[key] === undefined || obj[key] === "") throw new Error(`${label} ${obj.id ?? "?"} is missing ${key}`);
  return Object.fromEntries(keys.map((k) => [k, obj[k]]));
};

const games = extractArray("src/lib/famousGameData.ts", "export const FAMOUS_GAMES: FamousGame[] = [").map((g) =>
  require(g, ["id", "title", "year", "white", "black", "result", "event", "summary", "lesson", "criticalPly", "criticalLabel", "heroName", "historicalMove", "ending", "pgn"], "Game")
);
const positions = extractArray("src/lib/academyLessons.ts", "export const ACADEMY_POSITIONS: AcademyPosition[] = [").map((p) =>
  require(p, ["id", "title", "piece", "concept", "fen", "expectedMove", "question", "why", "opponentPlan", "takeaway", "orientation"], "Position")
);

const outputs = {
  "apps/mobile/lib/famousGameData.ts": `/**
 * Generated from ../../src/lib/famousGameData.ts (website FAMOUS_GAMES).
 * Do not edit directly. Regenerate: node scripts/sync-mobile-content.mjs
 */
export type FamousGame = {
  id: string;
  title: string;
  year: number;
  white: string;
  black: string;
  result: string;
  event: string;
  summary: string;
  lesson: string;
  /** Number of half-moves played before the famous move. */
  criticalPly: number;
  criticalLabel: string;
  heroName: string;
  /** SAN of the famous move at criticalPly. */
  historicalMove: string;
  ending: "checkmate" | "resignation";
  pgn: string;
};

export const famousGames: FamousGame[] = ${JSON.stringify(games, null, 2)};
`,
  "apps/mobile/lib/academyPositions.ts": `/**
 * Generated from ../../src/lib/academyLessons.ts (website ACADEMY_POSITIONS).
 * Do not edit directly. Regenerate: node scripts/sync-mobile-content.mjs
 */
export type AcademyPosition = {
  id: string;
  title: string;
  piece: string;
  concept: string;
  fen: string;
  /** UCI, e.g. "d1h5" */
  expectedMove: string;
  question: string;
  why: string;
  opponentPlan: string;
  takeaway: string;
  orientation: "w" | "b";
};

export const academyPositions: AcademyPosition[] = ${JSON.stringify(positions, null, 2)};
`,
};

let drift = false;
for (const [file, content] of Object.entries(outputs)) {
  const full = path.join(root, file);
  if (process.argv.includes("--check")) {
    let actual = "";
    try { actual = readFileSync(full, "utf8"); } catch {}
    if (actual !== content) { console.error(`${file} has drifted from the website. Run node scripts/sync-mobile-content.mjs`); drift = true; }
  } else {
    writeFileSync(full, content, "utf8");
  }
}
if (drift) process.exitCode = 1;
else console.log(`${process.argv.includes("--check") ? "Checked" : "Synced"} ${games.length} famous games and ${positions.length} Academy positions.`);

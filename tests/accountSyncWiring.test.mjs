import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function source(path) {
  return readFile(new URL(`../${path}`, import.meta.url), "utf8");
}

test("signed-in identity is passed only to sync-capable local surfaces", async () => {
  const app = await source("src/App.tsx");
  assert.match(app, /<LocalGame[\s\S]*userId=\{session\?\.user\.id\}/);
  assert.match(app, /<GameLibrary[\s\S]*userId=\{session\?\.user\.id\}/);
  assert.match(app, /<PuzzleMode[\s\S]*userId=\{session\?\.user\.id\}/);
  assert.match(app, /<HistoryMode[\s\S]*userId=\{session\?\.user\.id\}/);
});

test("Puzzles and Legends merge remote progress before writing it back", async () => {
  const puzzles = await source("src/components/PuzzleMode.tsx");
  assert.match(puzzles, /from\("player_progress"\)/);
  assert.match(puzzles, /mergePuzzleProgress/);
  assert.match(puzzles, /puzzle_progress:/);
  assert.match(puzzles, /if \(!cloudReady \|\| !userId \|\| !supabase\) return/);

  const history = await source("src/components/HistoryMode.tsx");
  assert.match(history, /from\("player_progress"\)/);
  assert.match(history, /mergeHistoryProgress/);
  assert.match(history, /legends_progress:/);
  assert.match(history, /if \(!cloudReady \|\| !userId \|\| !supabase\) return/);
});

test("Puzzles and Legends never upload the browser copy when the account could not be read", async () => {
  // A failed read followed by an upload would replace progress saved from the
  // iOS app or another browser with whatever this browser happens to hold.
  for (const file of ["src/components/PuzzleMode.tsx", "src/components/HistoryMode.tsx"]) {
    const code = await source(file);
    const read = code.slice(code.indexOf(".maybeSingle()"), code.indexOf("return () => {", code.indexOf(".maybeSingle()")));
    assert.match(read, /if \(error\) return;[\s\S]*setCloudReady\(true\)/, `${file}: a failed read leaves cloud writes off`);
    assert.doesNotMatch(read, /if \(!error && data\)/, `${file}: no fall-through to setCloudReady after an error`);
  }
});

test("account deletion on the website keeps the session and local data when the server did not delete", async () => {
  const panel = await source("src/components/AuthPanel.tsx");
  const start = panel.indexOf('"delete-account"');
  const failure = panel.indexOf("return;", start);
  const clear = panel.indexOf("clearLocalPlayerData({ forgetAccount: true })", start);
  const signOut = panel.indexOf("signOut(", start);
  assert.ok(start > 0 && failure > start, "failure path returns");
  assert.ok(clear > failure && signOut > clear, "local data and session are only cleared after the failure check");
  assert.match(panel.slice(start, failure), /if \(error \|\| data\?\.ok !== true\)/, "an unconfirmed deletion counts as a failure");
});

test("finished Practice games sync and My Games reconciles offline deletions", async () => {
  const practice = await source("src/components/LocalGame.tsx");
  assert.match(practice, /from\("saved_practice_games"\)/);
  assert.match(practice, /onConflict: "user_id,local_id"/);
  assert.match(practice, /if \(userId && supabase\)/);

  const library = await source("src/components/GameLibrary.tsx");
  assert.match(library, /loadGameLibraryTombstones/);
  assert.match(library, /replaceGameLibraryTombstones/);
  assert.match(library, /from\("saved_practice_games"\)/);
  assert.match(library, /\.delete\(\)/);
  assert.match(library, /\.limit\(50\)/);
});

test("sound and haptic preference sync remains optional and signed-in only", async () => {
  const practice = await source("src/components/LocalGame.tsx");
  assert.match(practice, /select\("preferences"\)/);
  assert.match(practice, /normalizeFeedbackSettings/);
  // The preferences object also holds Academy progress: change one key, never replace the object.
  assert.match(practice, /updatePlayerPreferences\(userId, \{ feedback: next \}\)/);
  assert.doesNotMatch(practice, /preferences: \{ feedback: next \}/);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { clearLocalPlayerData, GUEST_OWNER, LOCAL_PLAYER_OWNER_KEY, OWNER_STASHED_KEYS, prepareLocalDataForUser } from "../src/lib/localPlayerData.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
function storage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}
const ACADEMY = "chess-universe-academy-core-progress-v1";

test("stashed keys match the website modules' storage constants", () => {
  const sources = {
    "src/lib/academyProgress.ts": "chess-universe-academy-core-progress-v1",
    "src/lib/academyPlacement.ts": "chess-universe-academy-placement-v1",
    "src/lib/academyReviewState.ts": "chess-universe-adaptive-review-v1",
    "src/lib/endgameLessons.ts": "chess-universe-endgames-v1",
    "src/lib/pieceSchools.ts": "chess-universe-piece-schools-v1",
    "src/lib/opponentResponseLessons.ts": "chess-universe-opponent-response-v1",
    "src/lib/multiMovePuzzles.ts": "chess-universe-multi-move-v1",
    "src/lib/puzzleMastery.ts": "chess-universe-puzzle-mastery-v1",
  };
  for (const [file, key] of Object.entries(sources)) {
    assert.ok(read(file).includes(`"${key}"`), `${file} defines ${key}`);
    assert.ok(OWNER_STASHED_KEYS.includes(key), `${key} is owner-scoped`);
  }
  assert.ok(read("src/lib/academyReviewState.ts").includes('"chess-universe-academy-activity-v1"'));
  assert.ok(read("src/lib/puzzleMastery.ts").includes('"chess-universe-puzzle-streak-v1"'));
});

test("unattributed (legacy or signed-out) progress is never handed to the next account", () => {
  const s = storage({ [ACADEMY]: "made-signed-out-or-by-an-older-release" });
  prepareLocalDataForUser("alice", s);
  assert.equal(s.getItem(ACADEMY), null, "Alice does not receive it");
  clearLocalPlayerData({}, s);
  assert.equal(s.getItem(ACADEMY), "made-signed-out-or-by-an-older-release", "it stays with the guest");
});

test("older Academy progress stays with its account when another account signs in", () => {
  const s = storage({ [LOCAL_PLAYER_OWNER_KEY]: "alice", [ACADEMY]: "alice-progress" });
  prepareLocalDataForUser("alice", s); // recorded owner: this progress is Alice's
  assert.equal(s.getItem(ACADEMY), "alice-progress");
  prepareLocalDataForUser("bob", s);
  assert.equal(s.getItem(ACADEMY), null, "Bob starts clean");
  s.setItem(ACADEMY, "bob-progress");
  prepareLocalDataForUser("alice", s);
  assert.equal(s.getItem(ACADEMY), "alice-progress", "Alice gets hers back");
  prepareLocalDataForUser("bob", s);
  assert.equal(s.getItem(ACADEMY), "bob-progress");
});

test("sign-out sets progress aside (nothing lost); account deletion forgets it", () => {
  const s = storage({ [LOCAL_PLAYER_OWNER_KEY]: "alice", [ACADEMY]: "alice-progress", "chess-universe-academy-tutorial-v1:alice": "{}" });
  clearLocalPlayerData({}, s);
  assert.equal(s.getItem(ACADEMY), null);
  assert.equal(s.getItem(LOCAL_PLAYER_OWNER_KEY), null);
  prepareLocalDataForUser("alice", s);
  assert.equal(s.getItem(ACADEMY), "alice-progress", "restored after signing back in");

  clearLocalPlayerData({ forgetAccount: true }, s);
  assert.equal(s.getItem(ACADEMY), null);
  assert.equal(s.getItem(`${ACADEMY}@alice`), null);
  assert.equal(s.getItem("chess-universe-academy-tutorial-v1:alice"), null);
  prepareLocalDataForUser("alice", s);
  assert.equal(s.getItem(ACADEMY), null, "deleted account's progress is gone");
  assert.equal(GUEST_OWNER, "guest");
});

test("guest progress is kept for the guest when a returning account signs in", () => {
  const s = storage({ [`${ACADEMY}@alice`]: "alice-progress", [ACADEMY]: "guest-progress" });
  prepareLocalDataForUser("alice", s);
  assert.equal(s.getItem(ACADEMY), "alice-progress");
  clearLocalPlayerData({}, s);
  assert.equal(s.getItem(ACADEMY), "guest-progress");
});

test("account deletion on the website forgets local data", () => {
  assert.match(read("src/components/AuthPanel.tsx"), /clearLocalPlayerData\(\{ forgetAccount: true \}\)/);
});

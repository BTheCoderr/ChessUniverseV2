import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GUEST_OWNER, idList, loadOwned, mergeIds, ownedKey, sameIds, updateOwned } from "../lib/ownedStore.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { data, getItem: async (k) => data.get(k) ?? null, setItem: async (k, v) => void data.set(k, v), removeItem: async (k) => void data.delete(k) };
}
function fakeRemote(accounts = {}, { failRead = false, failWrite = false } = {}) {
  const writes = [];
  return {
    accounts, writes,
    load: async (id) => (failRead ? null : accounts[id] ?? []),
    save: async (id, value) => { if (failWrite) return false; writes.push([id, value]); accounts[id] = value; return true; },
  };
}
const opts = (storage, remote) => ({ storage, key: "puzzle-progress-v2", legacyKey: "puzzle-progress-v1", remote, empty: () => [], normalize: idList, merge: mergeIds, same: sameIds });

test("puzzle progress does not leak between accounts on one device", async () => {
  const storage = memoryStorage();
  const remote = fakeRemote({ alice: [], bob: [] });
  await updateOwned(opts(storage, remote), "alice", (c) => mergeIds(c, ["queen-mate-white"]));
  const bob = await loadOwned(opts(storage, remote), "bob");
  assert.deepEqual(bob.value, [], "Bob must not see Alice's solved puzzle");
  const alice = await loadOwned(opts(storage, remote), "alice");
  assert.deepEqual(alice.value, ["queen-mate-white"]);
  const guest = await loadOwned(opts(storage, null), null);
  assert.deepEqual(guest.value, []);
});

test("the unscoped 1.0 (4) key is never assigned to whichever account signs in first", async () => {
  const storage = memoryStorage({ "puzzle-progress-v1": JSON.stringify(["a", "b"]) });
  const remoteAlice = fakeRemote({ alice: [] });
  const first = await loadOwned(opts(storage, remoteAlice), "alice");
  assert.deepEqual(first.value, [], "Alice does not receive unattributed device progress");
  assert.equal(remoteAlice.writes.length, 0, "and nothing is uploaded to her account");
  assert.equal(storage.data.has("puzzle-progress-v1"), false, "legacy key migrated once");
  const guest = await loadOwned(opts(storage, null), null);
  assert.deepEqual(guest.value.sort(), ["a", "b"], "the signed-out guest still sees it");
  const guestAfterSolve = await updateOwned(opts(storage, null), null, (c) => mergeIds(c, ["c"]));
  assert.deepEqual(guestAfterSolve.value.sort(), ["a", "b", "c"]);
  const bob = await loadOwned(opts(storage, fakeRemote({ bob: [] })), "bob");
  assert.deepEqual(bob.value, []);
  assert.equal(GUEST_OWNER, "guest");
  assert.ok(storage.data.has(ownedKey("puzzle-progress-v2", "device-legacy")));
});

test("offline recovery: a save made while offline syncs on the next successful load", async () => {
  const storage = memoryStorage();
  const offline = fakeRemote({ alice: ["web-1"] }, { failRead: true });
  const saved = await updateOwned(opts(storage, offline), "alice", (c) => mergeIds(c, ["ios-offline"]));
  assert.equal(saved.synced, false);
  const online = fakeRemote({ alice: ["web-1"] });
  const loaded = await loadOwned(opts(storage, online), "alice");
  assert.equal(loaded.synced, true);
  assert.deepEqual(online.accounts.alice.sort(), ["ios-offline", "web-1"]);
});

test("account progress from the website is merged, never overwritten", async () => {
  const storage = memoryStorage();
  const remote = fakeRemote({ alice: ["from-web"] });
  const result = await updateOwned(opts(storage, remote), "alice", (c) => mergeIds(c, ["from-ios"]));
  assert.deepEqual(result.value.sort(), ["from-ios", "from-web"]);
  assert.deepEqual(remote.accounts.alice.sort(), ["from-ios", "from-web"]);
});

test("a failed account read never writes to the account", async () => {
  const storage = memoryStorage();
  const remote = fakeRemote({ alice: ["from-web"] }, { failRead: true });
  const result = await updateOwned(opts(storage, remote), "alice", (c) => mergeIds(c, ["x"]));
  assert.deepEqual(result.value, ["x"]);
  assert.equal(result.synced, false);
  assert.equal(remote.writes.length, 0);
});

test("puzzles, Legends and Academy positions use the owner-scoped store; screens reset on owner change", () => {
  const sync = read("lib/progressSync.ts");
  assert.match(sync, /key:"puzzle-progress-v2",legacyKey:PUZZLE_KEY/);
  assert.match(sync, /key:"academy-positions-v1"/);
  assert.match(sync, /\{\.\.\.prefs,\[POSITIONS_FIELD\]:value\}/, "positions keep other preferences");
  assert.match(read("lib/legendsProgress.ts"), /key: "legends-progress-v2"/);
  assert.match(read("app/puzzles.tsx"), /setLoading\(true\);setProgress\(\[\]\)/);
  assert.match(read("app/legends.tsx"), /setProgress\(\{\}\);/);
  assert.match(read("app/academy.tsx"), /setDone\(\[\]\);/);
});

test("account deletion clears every app-owned key on the device", () => {
  const storage = read("lib/storage.ts");
  assert.match(storage, /key\.startsWith\(PREFIX\)/);
  assert.match(read("app/account.tsx"), /await clearStoredData\(\)/);
});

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

test("the unscoped 1.0 (4) key migrates once into the first owner, then is removed", async () => {
  const storage = memoryStorage({ "puzzle-progress-v1": JSON.stringify(["a", "b"]) });
  const first = await loadOwned(opts(storage, fakeRemote({ alice: [] })), "alice");
  assert.deepEqual(first.value.sort(), ["a", "b"]);
  assert.equal(storage.data.has("puzzle-progress-v1"), false);
  const second = await loadOwned(opts(storage, fakeRemote({ bob: [] })), "bob");
  assert.deepEqual(second.value, []);
  assert.ok(storage.data.has(ownedKey("puzzle-progress-v2", "alice")));
  assert.equal(GUEST_OWNER, "guest");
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

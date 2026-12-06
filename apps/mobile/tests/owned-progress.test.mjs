import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { awardLegendMedal, countLegendAttempt, mergeLegends, normalizeLegends } from "../lib/legendsMerge.ts";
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

test("simultaneous saves on one device are all kept, on the device and on the account", async () => {
  const storage = memoryStorage();
  const remote = fakeRemote({ alice: ["from-web"] });
  const ids = Array.from({ length: 12 }, (_, i) => `puzzle-${i}`);
  // Twelve saves start at the same moment, each from the same stored value.
  const results = await Promise.all(ids.map((id) => updateOwned(opts(storage, remote), "alice", (c) => mergeIds(c, [id]))));
  const expected = [...ids, "from-web"].sort();
  assert.deepEqual(JSON.parse(storage.data.get(ownedKey("puzzle-progress-v2", "alice"))).sort(), expected, "no save overwrote another on the device");
  assert.deepEqual([...remote.accounts.alice].sort(), expected, "and the account has all of them");
  assert.ok(results.every((r) => r.synced));
});

test("a save made while a slow account load is in flight is not overwritten when the load returns", async () => {
  const key = ownedKey("puzzle-progress-v2", "alice");
  const storage = memoryStorage({ [key]: JSON.stringify(["solved-earlier"]) });
  const remote = fakeRemote({ alice: ["from-web"] });
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const slow = { ...remote, load: async (id) => { await gate; return remote.load(id); } };

  const loading = loadOwned(opts(storage, slow), "alice"); // device read done, account request hanging
  await new Promise((resolve) => setTimeout(resolve, 5));
  // A puzzle is solved meanwhile and that save cannot reach the account (connection drops).
  const saved = await updateOwned(opts(storage, fakeRemote({}, { failRead: true })), "alice", (c) => mergeIds(c, ["solved-during-load"]));
  assert.equal(saved.synced, false);

  release();
  const loaded = await loading;
  const expected = ["from-web", "solved-during-load", "solved-earlier"];
  assert.deepEqual([...loaded.value].sort(), expected);
  assert.deepEqual(JSON.parse(storage.data.get(key)).sort(), expected, "the device kept the puzzle solved during the load");
  assert.deepEqual([...remote.accounts.alice].sort(), expected, "and it was uploaded with the website's progress");
});

test("offline recovery: saves made offline and a save whose upload was rejected all reach the account later", async () => {
  const storage = memoryStorage();
  const account = { alice: ["from-web"] };
  // Offline: the account cannot be read, so nothing is uploaded and nothing is lost.
  const offline = fakeRemote(account, { failRead: true });
  await updateOwned(opts(storage, offline), "alice", (c) => mergeIds(c, ["offline-1"]));
  await updateOwned(opts(storage, offline), "alice", (c) => mergeIds(c, ["offline-2"]));
  assert.equal(offline.writes.length, 0);
  // Flaky: the account is read but the upload is rejected.
  const flaky = fakeRemote(account, { failWrite: true });
  const rejected = await updateOwned(opts(storage, flaky), "alice", (c) => mergeIds(c, ["upload-rejected"]));
  assert.equal(rejected.synced, false);
  assert.deepEqual(account.alice, ["from-web"], "the account still holds only the website's progress");
  // The app is closed and reopened offline: everything is still on the device.
  const reopened = await loadOwned(opts(storage, fakeRemote(account, { failRead: true })), "alice");
  assert.deepEqual([...reopened.value].sort(), ["from-web", "offline-1", "offline-2", "upload-rejected"]);
  // Back online: one load uploads everything, merged with the website's progress.
  const online = fakeRemote(account);
  const recovered = await loadOwned(opts(storage, online), "alice");
  assert.equal(recovered.synced, true);
  assert.deepEqual([...online.accounts.alice].sort(), ["from-web", "offline-1", "offline-2", "upload-rejected"]);
  // Another account on the same device received none of it.
  assert.deepEqual((await loadOwned(opts(storage, fakeRemote({ bob: [] })), "bob")).value, []);
});

const LEGEND_IDS = ["opera", "evergreen"];
const noMedals = () => normalizeLegends({}, LEGEND_IDS);
const legendOpts = (storage, remote) => ({
  storage, key: "legends-progress-v2", remote, empty: noMedals,
  normalize: (v) => normalizeLegends(v, LEGEND_IDS),
  merge: (a, b) => normalizeLegends(mergeLegends(a, b, LEGEND_IDS), LEGEND_IDS),
  same: (a, b) => JSON.stringify(normalizeLegends(a, LEGEND_IDS)) === JSON.stringify(normalizeLegends(b, LEGEND_IDS)),
});
function legendAccounts(accounts) {
  return { accounts, load: async (id) => accounts[id] ?? {}, save: async (id, value) => { accounts[id] = value; return true; } };
}

test("Legends medals earned by one account are never saved to, or shown for, the next account", async () => {
  const storage = memoryStorage();
  const remote = legendAccounts({ alice: {}, bob: {} });
  await updateOwned(legendOpts(storage, remote), "alice", (c) => awardLegendMedal(c, "opera", "replay"));
  await updateOwned(legendOpts(storage, remote), "alice", (c) => awardLegendMedal(c, "opera", "historical"));

  // Bob signs in on the same iPhone. The screen may still hold Alice's medals for a moment,
  // but a save carries only the change, applied to what is stored for Bob.
  assert.deepEqual((await loadOwned(legendOpts(storage, remote), "bob")).value, noMedals(), "Bob starts with no medals");
  const bob = await updateOwned(legendOpts(storage, remote), "bob", (c) => countLegendAttempt(c, "evergreen"));
  assert.deepEqual(bob.value.opera, { replay: false, historical: false, rewrite: false, attempts: 0 });
  assert.deepEqual(remote.accounts.bob.opera, { replay: false, historical: false, rewrite: false, attempts: 0 }, "nothing of Alice's reached Bob's account");
  assert.equal(remote.accounts.bob.evergreen.attempts, 1);
  assert.deepEqual(remote.accounts.alice.opera, { replay: true, historical: true, rewrite: false, attempts: 0 }, "Alice keeps exactly her own");
  assert.deepEqual((await loadOwned(legendOpts(storage, null), null)).value, noMedals(), "the signed-out guest sees neither");

  const screen = read("app/legends.tsx");
  const lib = read("lib/legendsProgress.ts");
  assert.doesNotMatch(screen, /saveLegendsProgress/, "the screen never writes its in-memory medals back");
  assert.doesNotMatch(lib, /merge\(current, progress\)/);
  assert.match(lib, /\(current\) => awardLegendMedal\(current, gameId, medal\)/);
  assert.match(lib, /\(current\) => countLegendAttempt\(current, gameId\)/);
  assert.match(screen, /setProgress\(\(shown\) => mergeLegendsProgress\(shown, p\)\)/, "a medal earned during the load stays on screen");
});

test("a Legends medal and a missed attempt saved at the same moment are both kept", async () => {
  const storage = memoryStorage();
  const remote = legendAccounts({ alice: { opera: { replay: true, attempts: 4 } } });
  await Promise.all([
    updateOwned(legendOpts(storage, remote), "alice", (c) => awardLegendMedal(c, "opera", "historical")),
    updateOwned(legendOpts(storage, remote), "alice", (c) => countLegendAttempt(c, "evergreen")),
    updateOwned(legendOpts(storage, remote), "alice", (c) => awardLegendMedal(c, "evergreen", "rewrite")),
  ]);
  const stored = JSON.parse(storage.data.get(ownedKey("legends-progress-v2", "alice")));
  assert.deepEqual(stored.opera, { replay: true, historical: true, rewrite: false, attempts: 4 }, "website medals and attempts are merged in");
  assert.deepEqual(stored.evergreen, { replay: false, historical: false, rewrite: true, attempts: 1 });
  assert.deepEqual(remote.accounts.alice.opera, stored.opera);
  assert.deepEqual(remote.accounts.alice.evergreen, stored.evergreen);
});

test("account deletion: a failed deletion keeps the session and local progress; a confirmed one clears the device", async () => {
  // Order in the Account screen: server call -> stop on any failure -> clear device -> local sign-out.
  const account = read("app/(tabs)/account.tsx");
  const call = account.indexOf('"delete-account"');
  const stop = account.indexOf("return;", call);
  const clear = account.indexOf("await clearStoredData()", call);
  const signOut = account.indexOf('signOut({scope:"local"})', call);
  assert.ok(call > 0 && stop > call && clear > stop && signOut > clear, "nothing is cleared before the server confirmed");
  const failure = account.slice(call, stop);
  assert.match(failure, /if\(error\)throw/, "a failed request stops here");
  assert.match(failure, /if\(data\?\.ok!==true\)throw/, "so does an unconfirmed deletion");
  assert.doesNotMatch(failure, /clearStoredData|signOut/);

  // On the device: three owners have progress.
  const storage = memoryStorage({ "puzzle-progress-v1": JSON.stringify(["legacy"]) });
  await updateOwned(opts(storage, fakeRemote({ alice: [] })), "alice", (c) => mergeIds(c, ["alice-1"]));
  await updateOwned(opts(storage, fakeRemote({ bob: [] })), "bob", (c) => mergeIds(c, ["bob-1"]));
  await updateOwned(opts(storage, null), null, (c) => mergeIds(c, ["guest-1"]));
  // Deletion failed (offline): nothing was removed, Alice still has her progress on the device.
  const kept = await loadOwned(opts(storage, fakeRemote({}, { failRead: true })), "alice");
  assert.deepEqual(kept.value, ["alice-1"]);
  // Deletion confirmed: clearStoredData() removes every chess-universe: key.
  storage.data.clear();
  const gone = fakeRemote({});
  assert.deepEqual((await loadOwned(opts(storage, gone), "alice")).value, [], "the deleted account's progress is gone from the device");
  assert.equal(gone.writes.length, 0, "and nothing is re-uploaded for it");
  assert.deepEqual((await loadOwned(opts(storage, null), null)).value, [], "the signed-out guest sees none of it");
});

test("puzzles, Legends and Academy positions use the owner-scoped store; screens reset on owner change", () => {
  const sync = read("lib/progressSync.ts");
  assert.match(sync, /key:"puzzle-progress-v2",legacyKey:PUZZLE_KEY/);
  assert.match(sync, /key:"academy-positions-v1"/);
  assert.match(sync, /\{\.\.\.prefs,\[POSITIONS_FIELD\]:value\}/, "positions keep other preferences");
  assert.match(read("lib/legendsProgress.ts"), /key: "legends-progress-v2"/);
  assert.match(read("app/(tabs)/puzzles.tsx"), /setLoading\(true\);setProgress\(\[\]\)/);
  assert.match(read("app/legends.tsx"), /setProgress\(\{\}\);/);
  assert.match(read("app/(tabs)/academy.tsx"), /setDone\(\[\]\);/);
});

test("account deletion clears every app-owned key on the device", () => {
  const storage = read("lib/storage.ts");
  assert.match(storage, /key\.startsWith\(PREFIX\)/);
  assert.match(read("app/(tabs)/account.tsx"), /await clearStoredData\(\)/);
});

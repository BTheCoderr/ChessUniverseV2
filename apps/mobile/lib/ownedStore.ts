/**
 * Per-owner local progress with safe account sync. Pure (no React Native or
 * Supabase imports) so the rules are unit-tested in Node.
 *
 * Rules (same as the guided Academy store):
 *  - Progress is stored per owner: an account id, or "guest" when signed out.
 *    Signing in as another account never shows the previous owner's progress.
 *  - A legacy unscoped key (written by 1.0 (4)) cannot say who made the
 *    progress, so it moves to a "device-legacy" bucket that is shown only to
 *    the signed-out guest and is never merged into an account. Signed-in
 *    players of 1.0 (4) already had that progress saved to their account.
 *  - When signed in, local and account progress are merged. Nothing is written
 *    to the account if it could not be read, so a failed request can never
 *    overwrite progress saved from another device or the website.
 */
export type OwnedStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export type OwnedRemote<T> = {
  /** Resolve null when the account could not be read. */
  load(userId: string): Promise<T | null>;
  /** Resolve false when the write failed. */
  save(userId: string, value: T): Promise<boolean>;
};

export type OwnedStoreOptions<T> = {
  storage: OwnedStorage;
  /** e.g. "puzzle-progress-v2" -> stored as "puzzle-progress-v2:<owner>" */
  key: string;
  legacyKey?: string;
  remote: OwnedRemote<T> | null;
  empty: () => T;
  normalize: (value: unknown) => T;
  merge: (a: T, b: T) => T;
  same: (a: T, b: T) => boolean;
};

export const GUEST_OWNER = "guest";
export const LEGACY_OWNER = "device-legacy";
export const ownedKey = (key: string, owner: string) => `${key}:${owner}`;

async function read<T>(o: OwnedStoreOptions<T>, key: string): Promise<T | null> {
  try {
    const raw = await o.storage.getItem(key);
    return raw ? o.normalize(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

async function write<T>(o: OwnedStoreOptions<T>, key: string, value: T) {
  try {
    await o.storage.setItem(key, JSON.stringify(value));
  } catch {
    // Still usable for this session.
  }
}

async function safeLoad<T>(o: OwnedStoreOptions<T>, userId: string) {
  try {
    const value = await o.remote!.load(userId);
    return value === null ? null : o.normalize(value);
  } catch {
    return null;
  }
}

async function safeSave<T>(o: OwnedStoreOptions<T>, userId: string, value: T) {
  try {
    return await o.remote!.save(userId, value);
  } catch {
    return false;
  }
}

/** Guest view = guest progress plus anything migrated from the legacy key. */
async function withLegacy<T>(o: OwnedStoreOptions<T>, value: T) {
  const legacy = await read(o, ownedKey(o.key, LEGACY_OWNER));
  return legacy ? o.merge(value, legacy) : value;
}

export type OwnedResult<T> = { value: T; synced: boolean };

/** Device progress for this owner, merged with the account when signed in. */
export async function loadOwned<T>(o: OwnedStoreOptions<T>, userId: string | null): Promise<OwnedResult<T>> {
  const owner = userId ?? GUEST_OWNER;
  const key = ownedKey(o.key, owner);
  let value = (await read(o, key)) ?? o.empty();
  if (o.legacyKey) {
    const legacy = await read(o, o.legacyKey);
    if (legacy) {
      const bucket = ownedKey(o.key, LEGACY_OWNER);
      await write(o, bucket, o.merge((await read(o, bucket)) ?? o.empty(), legacy));
      try {
        await o.storage.removeItem(o.legacyKey);
      } catch {
        // Retried on the next load.
      }
    }
  }
  if (!userId) return { value: await withLegacy(o, value), synced: false };
  if (!o.remote) return { value, synced: false };
  const remote = await safeLoad(o, userId);
  if (remote === null) return { value, synced: false };
  const merged = o.merge(value, remote);
  if (!o.same(merged, value)) await write(o, key, merged);
  const synced = o.same(merged, remote) ? true : await safeSave(o, userId, merged);
  return { value: merged, synced };
}

/** Apply a change for this owner, then merge it into the account (read before write). */
export async function updateOwned<T>(o: OwnedStoreOptions<T>, userId: string | null, change: (current: T) => T): Promise<OwnedResult<T>> {
  const key = ownedKey(o.key, userId ?? GUEST_OWNER);
  const current = (await read(o, key)) ?? o.empty();
  const next = change(current);
  await write(o, key, next);
  if (!userId) return { value: await withLegacy(o, next), synced: false };
  if (!o.remote) return { value: next, synced: false };
  const remote = await safeLoad(o, userId);
  if (remote === null) return { value: next, synced: false };
  const merged = o.merge(next, remote);
  if (!o.same(merged, next)) await write(o, key, merged);
  const synced = o.same(merged, remote) ? true : await safeSave(o, userId, merged);
  return { value: merged, synced };
}

// ---------- Helpers for id lists (puzzles, Academy positions) ----------
export function idList(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((v): v is string => typeof v === "string" && v.length > 0 && v.length <= 80))].slice(0, 500) : [];
}
export const mergeIds = (a: string[], b: string[]) => [...new Set([...a, ...b])];
export const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

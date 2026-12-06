import type { Session } from "@supabase/supabase-js";
import { famousGames } from "@/lib/famousGameData";
import { awardLegendMedal, countLegendAttempt, mergeLegends as mergeFor, normalizeLegends as normalizeFor, medalCount, type LegendMedal, type LegendsProgress } from "@/lib/legendsMerge";
import { loadOwned, updateOwned, type OwnedRemote, type OwnedStoreOptions } from "@/lib/ownedStore";
import { prefixedStorage } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

export { awardLegendMedal, countLegendAttempt, medalCount, type LegendMedal, type LegendRecord, type LegendsProgress } from "@/lib/legendsMerge";

const IDS = famousGames.map((g) => g.id);
const normalize = (value: unknown) => normalizeFor(value, IDS);
const merge = (a: LegendsProgress, b: LegendsProgress) => normalize(mergeFor(a, b, IDS));
const same = (a: LegendsProgress, b: LegendsProgress) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

export function totalMedals(progress: LegendsProgress) {
  return IDS.reduce((sum, id) => sum + medalCount(progress, id), 0);
}

// player_progress.legends_progress is shared with the website's Legends medals.
const remote: OwnedRemote<LegendsProgress> = {
  async load(userId) {
    const { data, error } = await supabase!.from("player_progress").select("legends_progress").eq("user_id", userId).maybeSingle();
    if (error) return null;
    return (data as { legends_progress?: LegendsProgress } | null)?.legends_progress ?? {};
  },
  async save(userId, value) {
    // Re-read so medals for games this app version doesn't know about (from a newer website) are kept.
    const { data, error: readError } = await supabase!.from("player_progress").select("legends_progress").eq("user_id", userId).maybeSingle();
    if (readError) return false;
    const current = (data as { legends_progress?: Record<string, unknown> } | null)?.legends_progress ?? {};
    const { error } = await supabase!
      .from("player_progress")
      .upsert({ user_id: userId, legends_progress: { ...current, ...mergeFor(value, current, IDS) }, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    return !error;
  },
};

function store(): OwnedStoreOptions<LegendsProgress> {
  return { storage: prefixedStorage, key: "legends-progress-v2", remote: supabase ? remote : null, empty: () => normalize({}), normalize, merge, same };
}

/** This owner's medals on the device, merged with the account when signed in. */
export async function loadLegendsProgress(session: Session | null): Promise<LegendsProgress> {
  return (await loadOwned(store(), session?.user.id ?? null)).value;
}

// Saves take only the change (one medal, one attempt) and apply it to what is
// stored for this owner. The screen's in-memory medals are never written back,
// so medals shown for one owner can never be saved to another.

/** Record one earned medal for this owner and merge it into the account. */
export async function recordLegendMedal(session: Session | null, gameId: string, medal: LegendMedal): Promise<LegendsProgress> {
  return (await updateOwned(store(), session?.user.id ?? null, (current) => awardLegendMedal(current, gameId, medal))).value;
}

/** Count one missed attempt for this owner and merge it into the account. */
export async function recordLegendAttempt(session: Session | null, gameId: string): Promise<LegendsProgress> {
  return (await updateOwned(store(), session?.user.id ?? null, (current) => countLegendAttempt(current, gameId))).value;
}

/** Medals shown on screen combined with what was just loaded for the same owner. */
export function mergeLegendsProgress(shown: LegendsProgress, loaded: LegendsProgress): LegendsProgress {
  return merge(shown, loaded);
}

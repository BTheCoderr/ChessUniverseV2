import type { Session } from "@supabase/supabase-js";
import { famousGames } from "@/lib/famousGameData";
import { mergeLegends as mergeFor, normalizeLegends as normalizeFor, medalCount, type LegendsProgress } from "@/lib/legendsMerge";
import { readJson, writeJson } from "@/lib/storage";
import { supabase } from "@/lib/supabase";

export { awardLegendMedal, emptyLegendRecord, medalCount, type LegendMedal, type LegendRecord, type LegendsProgress } from "@/lib/legendsMerge";

const KEY = "legends-progress-v1";
const IDS = famousGames.map((g) => g.id);
const normalizeLegends = (value: unknown) => normalizeFor(value, IDS);
const mergeLegends = (a: unknown, b: unknown) => mergeFor(a, b, IDS);

export function totalMedals(progress: LegendsProgress) {
  return IDS.reduce((sum, id) => sum + medalCount(progress, id), 0);
}

async function remoteLegends(session: Session) {
  if (!supabase) return null;
  const { data } = await supabase.from("player_progress").select("legends_progress").eq("user_id", session.user.id).maybeSingle();
  return (data as { legends_progress?: unknown } | null)?.legends_progress ?? {};
}

export async function loadLegendsProgress(session: Session | null): Promise<LegendsProgress> {
  const local = await readJson<LegendsProgress>(KEY, {});
  if (!session || !supabase) return normalizeLegends(local);
  try {
    const remote = await remoteLegends(session);
    const merged = mergeLegends(local, remote);
    await writeJson(KEY, merged);
    return normalizeLegends(merged);
  } catch {
    return normalizeLegends(local);
  }
}

export async function saveLegendsProgress(session: Session | null, progress: LegendsProgress) {
  const local = await readJson<LegendsProgress>(KEY, {});
  const merged = mergeLegends(progress, local);
  await writeJson(KEY, merged);
  if (!session || !supabase) return;
  try {
    const remote = await remoteLegends(session);
    await supabase
      .from("player_progress")
      .upsert({ user_id: session.user.id, legends_progress: mergeLegends(merged, remote), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  } catch {
    // Offline: local progress is kept and merged on the next successful load.
  }
}

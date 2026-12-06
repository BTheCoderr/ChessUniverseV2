/** Same shape as the website's HistoryProgress (player_progress.legends_progress). Pure, no imports. */
export type LegendMedal = "replay" | "historical" | "rewrite";
export type LegendRecord = { replay: boolean; historical: boolean; rewrite: boolean; attempts: number };
export type LegendsProgress = Record<string, LegendRecord>;

export function emptyLegendRecord(): LegendRecord {
  return { replay: false, historical: false, rewrite: false, attempts: 0 };
}

export function normalizeLegends(value: unknown, ids: readonly string[]): LegendsProgress {
  const out: LegendsProgress = {};
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  for (const id of ids) {
    const r = source[id] && typeof source[id] === "object" ? (source[id] as Record<string, unknown>) : {};
    out[id] = {
      replay: r.replay === true,
      historical: r.historical === true,
      rewrite: r.rewrite === true,
      attempts: typeof r.attempts === "number" && Number.isFinite(r.attempts) ? Math.max(0, Math.floor(r.attempts)) : 0,
    };
  }
  return out;
}

/** Medals are never lost: OR the booleans and keep the higher attempt count. Entries for other game ids are preserved. */
export function mergeLegends(a: unknown, b: unknown, ids: readonly string[]): LegendsProgress {
  const left = normalizeLegends(a, ids);
  const right = normalizeLegends(b, ids);
  const merged: LegendsProgress = {
    ...(b && typeof b === "object" ? (b as LegendsProgress) : {}),
    ...(a && typeof a === "object" ? (a as LegendsProgress) : {}),
  };
  for (const id of ids) {
    merged[id] = {
      replay: left[id].replay || right[id].replay,
      historical: left[id].historical || right[id].historical,
      rewrite: left[id].rewrite || right[id].rewrite,
      attempts: Math.max(left[id].attempts, right[id].attempts),
    };
  }
  return merged;
}

export function awardLegendMedal(progress: LegendsProgress, id: string, medal: LegendMedal): LegendsProgress {
  const current = progress[id] ?? emptyLegendRecord();
  if (current[medal]) return progress;
  return { ...progress, [id]: { ...current, [medal]: true } };
}

export function countLegendAttempt(progress: LegendsProgress, id: string): LegendsProgress {
  const current = progress[id] ?? emptyLegendRecord();
  return { ...progress, [id]: { ...current, attempts: current.attempts + 1 } };
}

export function medalCount(progress: LegendsProgress, id: string) {
  const r = progress[id];
  return r ? Number(r.replay) + Number(r.historical) + Number(r.rewrite) : 0;
}

/** Next unsolved puzzle after `from`, skipping every solved id. Never returns a solved puzzle or the current index. */
export function nextUnsolvedIndex(ids: readonly string[], solved: ReadonlySet<string>, from: number, extraSolved?: string): number | null {
  if (ids.length === 0) return null;
  const done = extraSolved ? new Set(solved).add(extraSolved) : solved;
  for (let step = 1; step < ids.length; step += 1) {
    const index = (from + step) % ids.length;
    if (!done.has(ids[index])) return index;
  }
  return null;
}

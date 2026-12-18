// "What if the cutoff were different?" Re-applies the engine's rule (act when score > cutoff)
// to the scores already recorded at each forecast capture. Read-only; changes nothing.
export const WHAT_IF_CUTOFFS = [0.1, 0.2, 0.3, 0.35, 0.4, 0.5, 0.6];
export const AUDIENCES = ["farmer", "shelter", "volunteer"];

// captures: [{ at: iso, decisions: [{ audience, p_event, threshold }] }] in any order.
export function captureScores(captures) {
  return captures
    .filter(c => c?.decisions?.length)
    .map(c => ({
      at: c.at,
      scores: Object.fromEntries(c.decisions.map(d => [d.audience, d.p_event])),
      cutoffs: Object.fromEntries(c.decisions.map(d => [d.audience, d.threshold])),
    }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

// For each cutoff, the first capture time at which each audience's score is above it, or null.
export function whatIfStarts(captures, cutoffs = WHAT_IF_CUTOFFS) {
  const points = captureScores(captures);
  const current = points.at(-1)?.cutoffs ?? {};
  return cutoffs.map(cutoff => ({
    cutoff,
    starts: Object.fromEntries(AUDIENCES.map(a => [a,
      points.find(p => typeof p.scores[a] === "number" && p.scores[a] > cutoff)?.at ?? null])),
    current: AUDIENCES.filter(a => Math.abs((current[a] ?? -1) - cutoff) < 1e-9),
  }));
}

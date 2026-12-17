// Reuse the engine's per-hour flags, including its within-model duration check.
export function summarizeModels(hourly, cutoff) {
  const models = Object.entries(hourly).map(([id, rows]) => {
    const coldest = rows.reduce((low, row) => row.effective_c < low.effective_c ? row : low);
    return {
      id, coldest, qualifies: rows.some(row => row.meets_rule),
      hours: Math.max(...rows.map(row => row.exposure_hours)),
    };
  });
  const hits = models.filter(m => m.qualifies).length;
  // With one remaining model the engine uses a separate fallback score.
  const exclusions = models.length < 3 ? [] : models.map(m => {
    const score = (hits - Number(m.qualifies)) / (models.length - 1);
    return { id: m.id, score, crosses: score > cutoff };
  });
  return { models, hits, exclusions };
}

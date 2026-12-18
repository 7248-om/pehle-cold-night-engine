// Summary of the saved warm December forecast (T3.3, light version). The engine run that shows
// zero triggers is backend/showcase.py; this only reads the same file to describe it.
export function forecastSummary(forecast) {
  const models = Object.entries(forecast?.models ?? {});
  const temps = models.flatMap(([, rows]) => rows.map(r => r.temp_2m_c)).filter(Number.isFinite);
  const hours = models.flatMap(([, rows]) => rows.map(r => r.hour)).sort();
  return {
    modelCount: models.length,
    airMinC: temps.length ? Math.min(...temps) : null,
    from: hours[0] ?? null,
    to: hours.at(-1) ?? null,
    fetchedAt: forecast?.fetched_at ?? null,
    source: forecast?.source ?? null,
  };
}

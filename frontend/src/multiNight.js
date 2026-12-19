// Pure helpers for multi-night forecast comparison (Phase 2).
// Keeps every night's tasks strictly separate and exposes missing forecasts explicitly.

export const NIGHT_CHOICES = [
  { id: "2026-01-14", labelEn: "2026-01-14 · cold demo snapshot", labelHi: "2026-01-14 · ठंडी रात (अभ्यास)" },
  { id: "2026-12-17", labelEn: "2026-12-17 · saved Open-Meteo (mild)", labelHi: "2026-12-17 · सहेजा Open-Meteo (सामान्य)" },
  { id: "2026-01-16", labelEn: "2026-01-16 · missing forecast example", labelHi: "2026-01-16 · पूर्वानुमान नहीं है" },
];

export const DEFAULT_NIGHTS = ["2026-01-14", "2026-12-17"];

export function nightCards(payload, lang = "en") {
  const nights = payload?.nights ?? [];
  return nights.map(item => {
    const missing = item.status === "missing_forecast";
    const tasks = Array.isArray(item.tasks) ? item.tasks : [];
    const safeTasks = tasks.filter(t => !t.night || t.night === item.night);
    return {
      night: item.night,
      farmId: item.farm_id,
      status: item.status,
      missing,
      source: item.source ?? null,
      forecastFetchedAt: item.forecast_fetched_at ?? null,
      fieldsAtRisk: item.fields_at_risk ?? 0,
      tasks: safeTasks,
      skipped: item.skipped ?? [],
      crewH: item.crew_h ?? 0,
      pumpH: item.pump_h ?? 0,
      benefitInr: item.benefit_inr ?? 0,
      missingMessage: missing
        ? (lang === "hi"
          ? (item.missing_reason_hi || `${item.night} के लिए पूर्वानुमान उपलब्ध नहीं है।`)
          : (item.missing_reason_en || `No stored forecast is available for ${item.night}.`))
        : "",
    };
  });
}

export function tasksAreSeparate(payload) {
  const nights = payload?.nights ?? [];
  return nights.every(entry =>
    (entry.tasks ?? []).every(task => !task.night || task.night === entry.night)
  );
}

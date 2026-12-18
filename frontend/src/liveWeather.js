// A04: a separate live Open-Meteo view. Never feeds the replay, alerts or plans.
export const LIVE_PLACE = { name: "Khandauli, Agra", lat: 27.32, lon: 78.08 };
export const LIVE_MODELS = ["gfs_global", "icon_global"];
export const DISAGREEMENT_C = 2.5; // Same spread the engine uses for WATCH.

export function liveUrl(place = LIVE_PLACE) {
  const q = new URLSearchParams({
    latitude: String(place.lat), longitude: String(place.lon),
    hourly: "temperature_2m", models: LIVE_MODELS.join(","),
    timezone: "Asia/Kolkata", forecast_days: "2",
  });
  return "https://api.open-meteo.com/v1/forecast?" + q;
}

// Minimum 2 m air temperature per model over the next `hours` hours from `now` (IST strings).
export function summarize(json, fetchedAt, now = fetchedAt, hours = 12) {
  const times = json?.hourly?.time;
  if (!Array.isArray(times) || !times.length) throw new Error("The provider returned no hourly data.");
  const start = now.slice(0, 13);
  const first = Math.max(0, times.findIndex(t => t.slice(0, 13) >= start));
  const span = times.slice(first, first + hours);
  const models = LIVE_MODELS.map(model => {
    const values = (json.hourly["temperature_2m_" + model] ?? []).slice(first, first + hours)
      .filter(v => typeof v === "number" && Number.isFinite(v));
    if (!values.length) return { model, min_c: null, at: null };
    const min = Math.min(...values);
    const index = (json.hourly["temperature_2m_" + model]).slice(first, first + hours).indexOf(min);
    return { model, min_c: min, at: span[index] ?? null };
  });
  const minima = models.map(m => m.min_c).filter(v => v != null);
  const spread = minima.length > 1 ? Math.round((Math.max(...minima) - Math.min(...minima)) * 10) / 10 : null;
  return {
    place: LIVE_PLACE.name, provider: "Open-Meteo", fetchedAt, from: span[0], to: span[span.length - 1],
    models, spread_c: spread, disagree: spread != null && spread >= DISAGREEMENT_C,
  };
}

export function ageMinutes(fetchedAt, now) {
  return Math.max(0, Math.round((Date.parse(now) - Date.parse(fetchedAt)) / 60000));
}

// Fetch with a timeout. `simulateOutage` exercises the failure path without the network.
export async function fetchLive({ fetcher = globalThis.fetch, timeoutMs = 8000, simulateOutage = false } = {}) {
  if (simulateOutage) throw new Error("Simulated provider outage.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetcher(liveUrl(), { signal: controller.signal });
    if (!response.ok) throw new Error(`Provider answered ${response.status}.`);
    return await response.json();
  } catch (error) {
    throw new Error(error?.name === "AbortError" ? "The provider did not answer in time." : error.message);
  } finally {
    clearTimeout(timer);
  }
}

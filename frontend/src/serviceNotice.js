// Plain-language notices for failures and old data. Wording only; no retries happen here.
export const STALE_MINUTES = 180;

const NOTICES = {
  NETWORK_ERROR: ["Cannot reach the Pehle server", "Check that the local API is running, then retry."],
  BACKEND_UNAVAILABLE: ["The Pehle server did not answer properly", "Check that the local API is running, then retry."],
  STORAGE_UNAVAILABLE: ["Storage is busy", "Nothing was lost. Retry the request."],
  FORECAST_UNAVAILABLE: ["No forecast yet at this time", "Move the clock to 21:00 IST or later."],
  CONFLICT: ["Someone else got there first", null],
};

export function errorNotice(error) {
  if (!error) return null;
  const [title, hint] = NOTICES[error.code] ?? ["Something went wrong", null];
  const network = error.status === 0 || error.code === "NETWORK_ERROR" || error.code === "BACKEND_UNAVAILABLE";
  return {
    title,
    detail: error.message && error.message !== hint ? error.message : null,
    hint,
    retry: Boolean(error.retryable) || network,
    code: error.code ?? "ERROR",
  };
}

export function freshness(ageMinutes) {
  if (!Number.isFinite(ageMinutes) || ageMinutes < 0) return { level: "unknown", label: "Age unknown" };
  const hours = Math.floor(ageMinutes / 60), minutes = ageMinutes % 60;
  const age = hours ? `${hours} h${minutes ? ` ${minutes} min` : ""}` : `${minutes} min`;
  return ageMinutes > STALE_MINUTES
    ? { level: "stale", label: `${age} old · check the forecast feed before acting` }
    : { level: "fresh", label: `${age} old` };
}

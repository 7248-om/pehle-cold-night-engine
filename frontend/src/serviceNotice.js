// Plain-language notices for failures and old data. Wording only; no retries happen here.
export const STALE_MINUTES = 180;

const NOTICES = {
  NETWORK_ERROR: ["Cannot reach the Pehle server", "Check that the local API is running, then retry."],
  BACKEND_UNAVAILABLE: ["Cannot reach the Pehle server", "Check that the local API is running, then retry."],
  STORAGE_UNAVAILABLE: ["Storage is busy", "Nothing was lost. Retry the request."],
  FORECAST_UNAVAILABLE: ["No forecast yet at this time", "Move the clock to 21:00 IST or later."],
  CONFLICT: ["Someone else got there first", null],
  REPLAY_EXPIRED: ["This replay has expired", "Start a new run to continue."],
  UNAUTHENTICATED: ["The local server restarted", "Its in-memory replay was cleared. Start a new run."],
};
// Errors that mean the run itself is gone, so retrying the same request cannot help.
const LOST_RUN = new Set(["UNAUTHENTICATED", "REPLAY_EXPIRED"]);

export function errorNotice(error) {
  if (!error) return null;
  const [title, hint] = NOTICES[error.code] ?? ["Something went wrong", null];
  const network = error.status === 0 || error.code === "NETWORK_ERROR" || error.code === "BACKEND_UNAVAILABLE";
  return {
    title,
    // The client's own generic text adds nothing next to the hint.
    detail: error.message && !LOST_RUN.has(error.code) && !/^Check that the Pehle server/.test(error.message) ? error.message : null,
    hint,
    action: LOST_RUN.has(error.code) ? "restart" : error.retryable || network ? "retry" : null,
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

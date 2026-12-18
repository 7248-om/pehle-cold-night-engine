// The night as six steps, each with a state at the current replay time.
// Built only from data the app already loaded. States: done · active · attention · waiting.
import { blanketPlan } from "./blanketPlan.js";

const RESERVED = new Set(["claimed", "picked_up", "delivered", "verified"]);
const clock = iso => (iso ? String(iso).slice(11, 16) : null);
const decision = (forecast, audience) => forecast?.decisions?.find(d => d.audience === audience) ?? null;

function windowState(d) {
  if (!d?.first_crossing) return "waiting";
  if (d.timing_state === "OPEN") return "active";
  return "done";
}

export function overviewKpis({ forecast, dashboard, dispatch }) {
  const sent = dashboard ? (dashboard.sent_total ?? dashboard.total ?? 0) : null;
  const flagged = dashboard?.follow_up?.filter(r => r.status === "FLAGGED").length ?? null;
  let blankets = null;
  if (forecast?.decisions && dispatch?.bundles) {
    const plan = blanketPlan(dispatch, forecast);
    if (plan.needed !== undefined) blankets = { covered: plan.covered, needed: plan.needed, unmet: plan.unmet };
  }
  const bundles = dispatch?.bundles
    ? { reserved: dispatch.bundles.filter(b => RESERVED.has(b.status)).length, total: dispatch.bundles.length }
    : null;
  return { sent, confirmed: dashboard?.confirmed ?? null, flagged, blankets, bundles };
}

export function journeySteps({ forecast, dashboard, dispatch, atEnd = false }) {
  const farmer = decision(forecast, "farmer");
  const shelter = decision(forecast, "shelter");
  const volunteer = decision(forecast, "volunteer");
  const k = overviewKpis({ forecast, dashboard, dispatch });
  const alertsOut = Boolean(farmer?.first_crossing) && (k.sent ?? 0) > 0;

  let confirmState = "waiting";
  let confirmDetail = "After alerts go out";
  if (alertsOut && k.confirmed !== null) {
    confirmDetail = `${k.confirmed} of ${k.sent} confirmed`;
    if (k.confirmed >= k.sent) confirmState = "done";
    else if (k.flagged > 0) { confirmState = "attention"; confirmDetail += ` · ${k.flagged} flagged`; }
    else confirmState = "active";
  }

  return [
    { id: "forecast", label: "Forecast", state: forecast ? "done" : "waiting",
      detail: forecast ? `Latest capture ${clock(forecast.forecast_at) ?? "—"} IST` : "First capture 21:00 IST" },
    { id: "alert", label: "Farmer alerts", state: alertsOut ? "done" : windowState(farmer),
      detail: alertsOut ? `${k.sent} sent from ${clock(farmer.first_crossing)} IST` : "Cutoff not crossed yet" },
    { id: "confirm", label: "Confirmations", state: confirmState, detail: confirmDetail },
    { id: "shelter", label: "Shelter prep", state: windowState(shelter),
      detail: shelter?.first_crossing
        ? (k.blankets ? `${k.blankets.covered} of ${k.blankets.needed} blankets covered` : `From ${clock(shelter.first_crossing)} IST`)
        : "Cutoff not crossed yet" },
    { id: "volunteer", label: "Volunteer delivery", state: windowState(volunteer),
      detail: volunteer?.first_crossing
        ? (k.bundles ? `${k.bundles.reserved} of ${k.bundles.total} bundles reserved` : `From ${clock(volunteer.first_crossing)} IST`)
        : "Cutoff not crossed yet" },
    { id: "report", label: "Dawn report", state: atEnd ? "done" : "waiting",
      detail: atEnd ? "Ready" : "At 05:00 IST" },
  ];
}

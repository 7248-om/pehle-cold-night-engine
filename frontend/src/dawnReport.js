import { blanketPlan } from "./blanketPlan.js";

const AUDIENCES = { farmer: "Farmer crop advice", shelter: "Shelter supplies", volunteer: "Volunteer blankets" };
const CLAIMED = new Set(["claimed", "picked_up", "delivered"]);
const parse = iso => Date.parse(String(iso).replace(/(\.\d{3})\d+/, "$1"));

// Minutes from send to confirmation for each confirmed alert, smallest first.
export function replyMinutes(events = []) {
  return events
    .filter(e => e.send_time && e.confirmed_at)
    .map(e => Math.round((parse(e.confirmed_at) - parse(e.send_time)) / 60000))
    .filter(m => Number.isFinite(m) && m >= 0)
    .sort((a, b) => a - b);
}

// Summarise one replayed night from data the app already loaded. Counts only what
// the local replay recorded; it says nothing about real frost, crops or people.
export function dawnReport({ forecast, dashboard, dispatch }) {
  if (!forecast?.decisions || !dashboard || !dispatch) return null;
  const actions = forecast.decisions
    .filter(d => AUDIENCES[d.audience])
    .map(d => ({ audience: d.audience, label: AUDIENCES[d.audience], firstCrossing: d.first_crossing ?? null }));
  const queue = dashboard.follow_up ?? [];
  const plan = blanketPlan(dispatch, forecast);
  const bundles = dispatch.bundles ?? [];
  return {
    actions,
    singleRule: forecast.single_rule?.first_trigger ?? null,
    alerts: {
      sent: dashboard.total,
      confirmed: dashboard.confirmed,
      flagged: queue.filter(r => r.status === "FLAGGED").map(r => r.name ?? r.farmer_id),
      awaiting: queue.length,
      screened: dashboard.community_size ?? null,
      replyMinutes: replyMinutes(dashboard.alert_events),
    },
    blankets: plan.needed === undefined ? null : { needed: plan.needed, covered: plan.covered, unmet: plan.unmet },
    bundles: {
      claimed: bundles.filter(b => CLAIMED.has(b.status)).length,
      total: bundles.length,
      reassigned: (dispatch.events ?? []).filter(e => e.event === "reassigned").length,
    },
  };
}

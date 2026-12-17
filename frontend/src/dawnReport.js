import { blanketPlan } from "./blanketPlan.js";

const AUDIENCES = { farmer: "Farmer crop advice", shelter: "Shelter supplies", volunteer: "Volunteer blankets" };
const CLAIMED = new Set(["claimed", "picked_up", "delivered"]);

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
    },
    blankets: plan.needed === undefined ? null : { needed: plan.needed, covered: plan.covered, unmet: plan.unmet },
    bundles: { claimed: bundles.filter(b => CLAIMED.has(b.status)).length, total: bundles.length },
  };
}

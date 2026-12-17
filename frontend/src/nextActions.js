import { blanketPlan } from "./blanketPlan.js";

// Ranked coordinator actions from fixed rules. Each item carries the data behind it.
// Rules, not a model: flagged visits by zone vulnerability, then blanket gaps, then the pickup plan.
export function nextActions({ dashboard, dispatch, forecast }) {
  const actions = [];
  const zones = dispatch?.zones ?? [];
  const vulnerability = name => zones.find(z => z.name === name)?.vulnerability_score ?? 0;
  const queue = dashboard?.follow_up ?? [];

  const byZone = new Map();
  for (const row of queue.filter(r => r.status === "FLAGGED")) {
    const list = byZone.get(row.zone) ?? [];
    list.push(row.name ?? row.farmer_id);
    byZone.set(row.zone, list);
  }
  const confirmedByZone = new Map();
  for (const ev of (dashboard?.alert_events ?? []).filter(e => e.status === "CONFIRMED" && e.zone)) {
    const list = confirmedByZone.get(ev.zone) ?? [];
    list.push(ev.name ?? ev.farmer_id);
    confirmedByZone.set(ev.zone, list);
  }
  [...byZone.entries()]
    .sort(([a], [b]) => vulnerability(b) - vulnerability(a) || String(a).localeCompare(String(b)))
    .forEach(([zone, names]) => {
      const helpers = confirmedByZone.get(zone);
      actions.push({
        kind: "visit",
        title: `Check in with ${names.join(", ")} in ${zone ?? "an unknown zone"}`,
        reason: `No reply after the reminder · zone vulnerability ${Math.round(vulnerability(zone) * 100)}%`,
        ...(helpers?.length ? {
          suggestion: `Suggestion: a confirmed farmer in ${zone} (${helpers.join(", ")}) could check on ${names.join(", ")}.`,
        } : {}),
      });
    });

  const reminded = queue.filter(r => r.status === "REMINDED");
  if (reminded.length) {
    actions.push({
      kind: "watch",
      title: `Watch ${reminded.length} reminded ${reminded.length === 1 ? "farmer" : "farmers"}`,
      reason: `Reminder sent, no reply yet: ${reminded.map(r => r.name ?? r.farmer_id).join(", ")}`,
    });
  }

  if (dispatch && forecast?.decisions) {
    const plan = blanketPlan(dispatch, forecast);
    if (plan.unmet > 0) {
      const short = plan.zones.filter(z => z.unmet > 0).map(z => `${z.name} ${z.unmet}`).join(", ");
      actions.push({
        kind: "blankets",
        title: `Find ${plan.unmet} more blankets`,
        reason: `${plan.covered} of ${plan.needed} covered by planned bundles · short: ${short}`,
      });
    }
    const open = (dispatch.bundles ?? []).filter(b => b.status === "available").map(b => b.bundle_id);
    if (plan.phase === "Pickup open" && open.length) {
      actions.push({ kind: "pickup", title: `Assign ${open.join(", ")} to volunteers`, reason: "Volunteer pickup window is open" });
    } else if (plan.phase === "Prepare stock" && open.length) {
      actions.push({ kind: "prepare", title: `Prepare ${open.join(", ")} at collection points`, reason: "Shelter window is open; volunteer pickup has not started" });
    }
  }
  return actions;
}

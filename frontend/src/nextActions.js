// Ranked coordinator actions from fixed rules. Each item carries the data behind it.
// Rules, not a model: flagged visits by zone, then farmers still inside the reminder window.
export function nextActions({ dashboard }) {
  const actions = [];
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
    .sort(([a], [b]) => String(a).localeCompare(String(b)))
    .forEach(([zone, names]) => {
      const helpers = confirmedByZone.get(zone);
      actions.push({
        kind: "visit",
        title: `Check in with ${names.join(", ")} in ${zone ?? "an unknown zone"}`,
        reason: "No reply after the reminder",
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

  return actions;
}

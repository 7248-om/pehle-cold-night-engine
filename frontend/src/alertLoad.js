// Alert-fatigue summary: how many messages each farmer got tonight, and the simulated past record.
export function alertLoad(events = [], history = []) {
  const perFarmer = new Map();
  let reminders = 0;
  for (const e of events) {
    const row = perFarmer.get(e.farmer_id) ?? { alerts: 0, reminders: 0 };
    row.alerts += 1;
    if (e.reminded_at) { row.reminders += 1; reminders += 1; }
    perFarmer.set(e.farmer_id, row);
  }
  const rows = [...perFarmer.values()];
  return {
    farmers: rows.length,
    alerts: events.length,
    reminders,
    maxAlertsPerFarmer: rows.reduce((m, r) => Math.max(m, r.alerts), 0),
    maxMessagesPerFarmer: rows.reduce((m, r) => Math.max(m, r.alerts + r.reminders), 0),
    pastNights: history.length,
    pastFalseAlarms: history.filter(h => h.outcome === "false_alarm").length,
  };
}

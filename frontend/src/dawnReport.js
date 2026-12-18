const AUDIENCES = { farmer: "Farmer crop advice" };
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
export function dawnReport({ forecast, dashboard }) {
  if (!forecast?.decisions || !dashboard) return null;
  const actions = forecast.decisions
    .filter(d => AUDIENCES[d.audience])
    .map(d => ({ audience: d.audience, label: AUDIENCES[d.audience], firstCrossing: d.first_crossing ?? null }));
  const queue = dashboard.follow_up ?? [];
  return {
    actions,
    singleRule: forecast.single_rule?.first_trigger ?? null,
    alerts: {
      sent: dashboard.sent_total ?? dashboard.total,
      confirmed: dashboard.confirmed,
      flagged: queue.filter(r => r.status === "FLAGGED").map(r => r.name ?? r.farmer_id),
      awaiting: queue.length,
      screened: dashboard.community_size ?? null,
      replyMinutes: replyMinutes(dashboard.alert_events),
    },
  };
}

// Exportable replay log marked simulated, built solely from data already loaded on screen.
export function nightLog({ forecast, dashboard }) {
  const summary = dawnReport({ forecast, dashboard });
  if (!summary) return null;
  return {
    simulated: true,
    notice: "Simulated replay log from Pehle local demo. Not real weather, crop, alert delivery, or field outcomes.",
    run_id: forecast.run_id ?? null,
    as_of: forecast.as_of ?? dashboard.as_of ?? null,
    summary,
    alert_events: dashboard.alert_events ?? [],
    not_alerted: dashboard.not_alerted ?? [],
  };
}

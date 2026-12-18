// The night as four steps, each with a state at the current replay time.
// Built only from data the app already loaded. States: done · active · attention · waiting.
const clock = iso => (iso ? String(iso).slice(11, 16) : null);
const decision = (forecast, audience) => forecast?.decisions?.find(d => d.audience === audience) ?? null;

function windowState(d) {
  if (!d?.first_crossing) return "waiting";
  if (d.timing_state === "OPEN") return "active";
  return "done";
}

export function overviewKpis({ dashboard }) {
  const sent = dashboard ? (dashboard.sent_total ?? dashboard.total ?? 0) : null;
  const flagged = dashboard?.follow_up?.filter(r => r.status === "FLAGGED").length ?? null;
  return { sent, confirmed: dashboard?.confirmed ?? null, flagged };
}

export function journeySteps({ forecast, dashboard, atEnd = false }) {
  const farmer = decision(forecast, "farmer");
  const k = overviewKpis({ dashboard });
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
    { id: "report", label: "Dawn report", state: atEnd ? "done" : "waiting",
      detail: atEnd ? "Ready" : "At 05:00 IST" },
  ];
}

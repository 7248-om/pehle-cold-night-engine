import React from "react";
import "./community.css";
import { alertLoad } from "./alertLoad.js";

const stages = {
  FLAGGED: { rank: 0, hint: "Check in directly" },
  REMINDED: { rank: 1, hint: "Awaiting reply after reminder" },
  PENDING: { rank: 2, hint: "Awaiting first reply" },
};
const outcomes = { false_alarm: "False alarm", correct_alert: "Correct alert" };
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const day = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
});

export default function CommunityDashboard({ data }) {
  const { confirmed, total, follow_up: queue, history, not_alerted: notAlerted = [] } = data;
  const flagged = queue.filter(row => row.status === "FLAGGED");
  const load = alertLoad(data.alert_events ?? [], history ?? []);
  const sorted = [...queue].sort((a, b) => stages[a.status].rank - stages[b.status].rank);
  return (
    <div className="community">
      <section className="community-summary" aria-label="Confirmation progress">
        <div className="community-line">
          <div><strong>{confirmed} / {total}</strong> {data.forecast_driven ? "alerts confirmed" : "farmers confirmed"}</div>
          <span>{queue.length} awaiting confirmation</span>
        </div>
        {data.forecast_driven && <p>{data.community_size} farmers screened · {data.community_size - total} outside the alert list</p>}
        <progress aria-label="Farmers confirmed" max={total || 1} value={confirmed} />
        <div className="community-line">
          <span>{queue.filter(r => r.status === "PENDING").length} pending</span>
          <span>{queue.filter(r => r.status === "REMINDED").length} reminded</span>
          <span>{flagged.length} flagged</span>
        </div>
      </section>
      {flagged.length > 0 && (
        <p role="alert"><strong>Coordinator follow-up needed</strong> · No reply after the reminder from {flagged.map(r => r.name).join(", ")}.</p>
      )}
      <div className="community-columns">
        <section>
          <h3>Follow-up queue</h3>
          {sorted.length === 0 && <p>No outstanding alerts.</p>}
          <ul>
            {sorted.map(row => (
              <li className="community-line" key={row.alert_id}>
                <div>
                  <strong>{row.name}</strong> · {row.farmer_id}
                  <small>{row.zone} · {row.alert_id}</small>
                </div>
                <div>
                  <span className="stage" data-stage={row.status}>{row.status}</span>
                  <small>{stages[row.status].hint}</small>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>Simulated alert history</h3>
          <p>Fictional outcomes for the demo. A farmer’s reply only confirms they reviewed the advice.</p>
          {data.forecast_driven && load.alerts > 0 && (
            <p className="alert-load">
              <strong>Alert load tonight:</strong> at most {plural(load.maxAlertsPerFarmer, "alert")} and {plural(load.maxMessagesPerFarmer - load.maxAlertsPerFarmer, "reminder")} per farmer
              ({load.alerts} alerts, {load.reminders} reminders). Each farmer gets one alert per night, however often the forecast updates.
              {load.pastNights > 0 && <> Past record (simulated): {load.pastFalseAlarms} false {load.pastFalseAlarms === 1 ? "alarm" : "alarms"} in {load.pastNights} alert nights. Too many false alarms teach people to ignore alerts.</>}
            </p>
          )}
          <ul>
            {history.map((row, index) => (
              <li className="community-line" key={row.night + index}>
                <time dateTime={row.night}>{day.format(new Date(row.night))}</time>
                <strong>{outcomes[row.outcome] || row.outcome}</strong>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {notAlerted.length > 0 && (
        <section className="community-not-alerted" aria-label="Screened, not alerted in this replay">
          <h3>Why not alerted? ({notAlerted.length} screened in this replay)</h3>
          <p>These profiles were screened against the forecast and stayed below their crop alert rule.</p>
          <ul>
            {notAlerted.map(row => (
              <li className="community-line" key={row.farmer_id}>
                <div>
                  <strong>{row.name}</strong> · {row.farmer_id}
                  <small>
                    {row.zone} · {row.crop} ({row.stage.replaceAll("_", " ")}) · boundary {row.boundary_c}°C · {row.models_met}/{row.model_count} models met it
                  </small>
                </div>
                <small>{row.reason}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

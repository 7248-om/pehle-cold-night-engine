import React from "react";
import { dawnReport, nightLog } from "./dawnReport.js";

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const at = iso => (iso ? clock.format(new Date(iso)) + " IST" : "Did not cross");
const minutes = list => list.length === 1 ? `${list[0]} min` : `${list[0]}–${list[list.length - 1]} min`;

// Questions this replay cannot answer. A field pilot would need to measure them.
const PILOT = [
  "Whether fields that were covered had less frost damage than fields that were not, using field thermometers and crop checks",
  "How many alerts were false alarms or missed cold nights across a whole season",
  "Whether farmers act on the advice, not only tap Done, and how quickly",
  "Real costs of each action for farmers, shelters and volunteers, to replace the demo cutoffs",
  "Blankets actually delivered and people actually sheltered, counted on site",
];

// End-of-night summary of the local replay. Records what the demo did, not real outcomes.
export default function DawnReport({ forecast, dashboard, dispatch }) {
  const report = dawnReport({ forecast, dashboard, dispatch });
  if (!report) return null;
  const { alerts, blankets, bundles } = report;

  function downloadLog() {
    const log = nightLog({ forecast, dashboard, dispatch });
    if (!log) return;
    const blob = new Blob([JSON.stringify(log, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pehle-simulated-night-log${log.run_id ? `-${log.run_id}` : ""}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
  return (
    <section className="dawn" aria-labelledby="dawn-title">
      <h3 id="dawn-title">Night report · 05:00 IST</h3>
      <p className="dawn-note">Simulated night. This lists what the local replay recorded, not frost, crop or health outcomes.</p>
      <h4>Recorded in this replay</h4>
      <dl>
        <div>
          <dt>When each action started</dt>
          <dd>
            <ul>
              {report.actions.map(a => <li key={a.audience}>{a.label}: <strong>{at(a.firstCrossing)}</strong></li>)}
            </ul>
            {report.singleRule && <span>A single cold alarm would have alerted all of them at {at(report.singleRule)}.</span>}
          </dd>
        </div>
        <div>
          <dt>Farmer alerts</dt>
          <dd>
            <strong>{alerts.confirmed} of {alerts.sent}</strong> confirmed
            {alerts.screened !== null && <> · {alerts.screened} farmers screened</>}
            {alerts.replyMinutes.length > 0 && <><br />Replies came {minutes(alerts.replyMinutes)} after sending</>}
            {alerts.flagged.length > 0 && <><br />Follow up in person: {alerts.flagged.join(", ")}</>}
          </dd>
        </div>
        {blankets && (
          <div>
            <dt>Blankets</dt>
            <dd><strong>{blankets.covered} of {blankets.needed}</strong> covered · {blankets.unmet} still needed</dd>
          </div>
        )}
        <div>
          <dt>Bundles</dt>
          <dd>
            <strong>{bundles.claimed} of {bundles.total}</strong> reserved by a volunteer
            {bundles.reassigned > 0 && <> · {bundles.reassigned} reassigned</>}
          </dd>
        </div>
      </dl>
      <h4>What a field pilot would need to measure</h4>
      <p className="dawn-note">This replay cannot show any of these. They are the open questions, not results.</p>
      <ul className="dawn-pilot">
        {PILOT.map(item => <li key={item}>{item}</li>)}
      </ul>
      <div className="dawn-actions">
        <button type="button" className="dawn-print" onClick={() => window.print()}>Print night report</button>
        <button type="button" className="dawn-print" onClick={downloadLog}>Download night log (JSON)</button>
      </div>
    </section>
  );
}

import React from "react";
import { dawnReport } from "./dawnReport.js";

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const at = iso => (iso ? clock.format(new Date(iso)) + " IST" : "Did not cross");

// End-of-night summary of the local replay. Records what the demo did, not real outcomes.
export default function DawnReport({ forecast, dashboard, dispatch }) {
  const report = dawnReport({ forecast, dashboard, dispatch });
  if (!report) return null;
  const { alerts, blankets, bundles } = report;
  return (
    <section className="dawn" aria-labelledby="dawn-title">
      <h3 id="dawn-title">Night report · 05:00 IST</h3>
      <p className="dawn-note">Simulated night. This lists what the local replay recorded, not frost, crop or health outcomes.</p>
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
          <dd><strong>{bundles.claimed} of {bundles.total}</strong> reserved by a volunteer</dd>
        </div>
      </dl>
    </section>
  );
}

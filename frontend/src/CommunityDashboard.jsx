import React from "react";
import "./community.css";
import { alertLoad } from "./alertLoad.js";
import { label } from "./coordLabels.js";

const stages = { FLAGGED: { rank: 0 }, REMINDED: { rank: 1 }, PENDING: { rank: 2 } };
const LABEL_OUTCOMES = new Set(["false_alarm", "correct_alert"]);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const day = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
});

export default function CommunityDashboard({ data, lang = "en" }) {
  const t = (key, vars) => label(lang, key, vars);
  const { confirmed, total, follow_up: queue, history, not_alerted: notAlerted = [] } = data;
  const flagged = queue.filter(row => row.status === "FLAGGED");
  const load = alertLoad(data.alert_events ?? [], history ?? []);
  const sorted = [...queue].sort((a, b) => stages[a.status].rank - stages[b.status].rank);
  return (
    <div className="community" lang={lang}>
      <section className="community-summary" aria-label="Confirmation progress">
        <div className="community-line">
          <div><strong>{confirmed} / {total}</strong> {t(data.forecast_driven ? "alertsConfirmed" : "farmersConfirmed")}</div>
          <span>{t("awaiting", { n: queue.length })}</span>
        </div>
        {data.forecast_driven && <p>{t("screened", { n: data.community_size, m: data.community_size - total })}</p>}
        <progress aria-label="Farmers confirmed" max={total || 1} value={confirmed} />
        <div className="community-line">
          <span>{t("pending", { n: queue.filter(r => r.status === "PENDING").length })}</span>
          <span>{t("reminded", { n: queue.filter(r => r.status === "REMINDED").length })}</span>
          <span>{t("flagged", { n: flagged.length })}</span>
        </div>
      </section>
      {flagged.length > 0 && (
        <p role="alert"><strong>{t("followUpNeeded")}</strong> · {t("noReplyFrom", { names: flagged.map(r => r.name).join(", ") })}</p>
      )}
      <div className="community-columns">
        <section>
          <h3>{t("followUpQueue")}</h3>
          {sorted.length === 0 && <p>{t("noOutstanding")}</p>}
          <ul>
            {sorted.map(row => (
              <li className="community-line" key={row.alert_id}>
                <div>
                  <strong>{row.name}</strong> · {row.farmer_id}
                  <small>{row.zone} · {row.alert_id}</small>
                </div>
                <div>
                  <span className="stage" data-stage={row.status}>{row.status}</span>
                  <small>{t(`hint_${row.status}`)}</small>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h3>{t("history")}</h3>
          <p>{t("historyNote")}</p>
          {data.forecast_driven && load.alerts > 0 && (
            <p className="alert-load" lang="en">
              <strong>Alert load tonight:</strong> at most {plural(load.maxAlertsPerFarmer, "alert")} and {plural(load.maxMessagesPerFarmer - load.maxAlertsPerFarmer, "reminder")} per farmer
              ({load.alerts} alerts, {load.reminders} reminders). Each farmer gets one alert per night, however often the forecast updates.
              {load.pastNights > 0 && <> Past record (simulated): {load.pastFalseAlarms} false {load.pastFalseAlarms === 1 ? "alarm" : "alarms"} in {load.pastNights} alert nights. Too many false alarms teach people to ignore alerts.</>}
            </p>
          )}
          <ul>
            {history.map((row, index) => (
              <li className="community-line" key={row.night + index}>
                <time dateTime={row.night}>{day.format(new Date(row.night))}</time>
                <strong>{LABEL_OUTCOMES.has(row.outcome) ? t(`outcome_${row.outcome}`) : row.outcome}</strong>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {notAlerted.length > 0 && (
        <section className="community-not-alerted" aria-label="Screened, not alerted in this replay">
          <h3>{t("whyNot", { n: notAlerted.length })}</h3>
          <p>{t("whyNotNote")}</p>
          <ul>
            {notAlerted.map(row => (
              <li className="community-line" key={row.farmer_id}>
                <div>
                  <strong>{row.name}</strong> · {row.farmer_id}
                  <small>
                    {row.zone} · {row.crop} ({row.stage.replaceAll("_", " ")}) · boundary {row.boundary_c}°C · {row.models_met}/{row.model_count} models met it
                  </small>
                </div>
                <small lang="en">{row.reason}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

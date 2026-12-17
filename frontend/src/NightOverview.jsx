import React from "react";
import "./night.css";

const actions = {
  farmer: ["Farmer", "Review crop advice", "farmer"],
  shelter: ["Shelter", "Prepare supplies", "dispatch"],
  volunteer: ["Volunteer", "Reserve blankets", "dispatch"],
};
const status = { OPEN: "Window open", WAITING: "Waiting", CLEARED: "Cleared", EXPIRED: "Window closed", UNTIMED: "No window" };
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });

export default function NightOverview({ forecast, onSelect, busy }) {
  return (
    <section className="night" aria-label="Decisions so far">
      <strong>Who needs to act before dawn?</strong>
      <div className="night-grid">
        {forecast.decisions.map(d => {
          const [label, action, tab] = actions[d.audience];
          return <button key={d.audience} data-active={d.timing_state === "OPEN"}
            disabled={busy || forecast.read_only} onClick={() => onSelect(tab)}>
            <span>{label} · {status[d.timing_state]}</span>
            <strong>{action} →</strong>
            <span>{d.first_crossing ? "First trigger " + clock.format(new Date(d.first_crossing)) + " IST" : "No trigger yet"}</span>
          </button>;
        })}
      </div>
      <small>Each action has its own cutoff. Move the clock forward to see when the next one opens.</small>
    </section>
  );
}

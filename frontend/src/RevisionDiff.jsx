import React from "react";
import { revisionDiff } from "./revisionDiff.js";

const pct = v => (v == null ? "—" : (v * 100).toFixed(1) + "%");
const shortIst = iso => (iso
  ? new Date(iso).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }) + " IST"
  : "");

export default function RevisionDiff({ previous, current }) {
  const diff = revisionDiff(previous, current);
  if (!diff) return null;

  const crossed = diff.rows.filter(r => r.flipped && r.afterAlert);
  const cleared = diff.rows.filter(r => r.flipped && !r.afterAlert);

  return (
    <section className="revision-diff" aria-label="What changed in this forecast">
      <div className="revision-head">
        <h3>What changed at {shortIst(current.as_of)}</h3>
        <span className="revision-note">From {shortIst(previous.as_of)} · simulated replay</span>
      </div>
      <p className="revision-summary">
        {diff.addedModels.length > 0
          ? `New forecast model arrived: ${diff.addedModels.join(", ")}.`
          : "Forecast capture revised."}
        {crossed.length > 0 && ` ${crossed.map(r => `${r.label} crossed its ${pct(r.threshold)} cutoff`).join("; ")}.`}
        {cleared.length > 0 && ` ${cleared.map(r => `${r.label} fell below its ${pct(r.threshold)} cutoff`).join("; ")}.`}
      </p>
      <ul>
        {diff.rows.map(row => (
          <li key={row.audience} data-flipped={row.flipped ? "true" : undefined}>
            <strong>{row.label}</strong>
            <span>{pct(row.before)} → {pct(row.after)} (cutoff {pct(row.threshold)})</span>
            <span className="revision-status">
              {row.flipped
                ? row.afterAlert ? "Crossed cutoff" : "Below cutoff"
                : row.afterAlert ? "Above cutoff" : "Below cutoff"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

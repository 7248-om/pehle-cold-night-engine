import React, { useEffect, useState } from "react";
import catalogue from "../../backend/data/crops.json";
import { fetchDecisions } from "./apiClient.js";
import { cropCompare } from "./cropCompare.js";
import { FARMER_PROFILES } from "./replayConfig.js";

const pct = v => typeof v === "number" ? `${Math.round(v * 100)}%` : "—";

// Why Sita and not Geeta? Three crops under the same simulated night, side by side.
export default function CropCompare({ runId, asOf }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);

  useEffect(() => {
    if (!open || !runId || !asOf) return undefined;
    let live = true;
    setRows(null);
    Promise.all(FARMER_PROFILES.map(profile => fetchDecisions(runId, { asOf, farmerId: profile.farmerId })
      .then(data => ({ profile, data })).catch(() => null)))
      .then(results => { if (live) setRows(cropCompare(results, catalogue)); });
    return () => { live = false; };
  }, [open, runId, asOf]);

  return (
    <details className="compare crop-compare" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary><strong>Three crops, one night</strong></summary>
      <p>The same simulated forecast, screened against each crop's damage boundary. Each crop has its own cutoff from its cost and loss weights.</p>
      {!rows ? <p>Loading…</p> : (
        <div className="crop-compare-grid">
          {rows.map(r => (
            <section key={r.farmerId} data-alert={r.alert}>
              <h4>{r.crop} <small>{r.stage}</small></h4>
              <p className="crop-who">{r.name} · {r.farmerId}</p>
              <dl>
                <dt>Damage boundary</dt><dd>{r.boundaryC}°C{r.placeholder && <small> · demo placeholder</small>}</dd>
                <dt>Models meeting it</dt><dd>{r.modelsMet ?? "—"} of {r.modelCount ?? "—"} ({pct(r.score)})</dd>
                <dt>Farmer cutoff</dt><dd>above {pct(r.cutoff)}</dd>
              </dl>
              <p className="crop-decision">{r.alert ? "Alert: review crop advice" : "No alert in this replay"}</p>
            </section>
          ))}
        </div>
      )}
      <small>Scores are model agreement in a simulation, not frost probabilities. Boundaries and weights need local review; see docs/crop-evidence.md.</small>
    </details>
  );
}

import React, { useEffect, useState } from "react";
import { fetchDecisions } from "./apiClient.js";
import { AUDIENCES, whatIfStarts } from "./whatIf.js";

const CAPTURES = ["2026-01-14T21:00:00+05:30", "2026-01-15T00:00:00+05:30", "2026-01-15T03:00:00+05:30"];
const LABELS = { farmer: "Farmer", shelter: "Shelter", volunteer: "Volunteers" };
const clock = iso => iso ? iso.slice(11, 16) : "—";

// Read-only table: when would each action have started with a different cutoff?
// Only forecast captures up to the current replay time are used, so it never shows the future.
export default function WhatIfCutoffs({ runId, farmerId, current }) {
  const [open, setOpen] = useState(false);
  const [captures, setCaptures] = useState(null);
  const nowIso = current?.as_of;

  useEffect(() => {
    if (!open || !runId || !current) return undefined;
    let live = true;
    const now = Date.parse(nowIso);
    const earlier = CAPTURES.filter(at => Date.parse(at) < now);
    Promise.all(earlier.map(at => fetchDecisions(runId, { asOf: at, farmerId })
      .then(d => ({ at, decisions: d.decisions })).catch(() => null)))
      .then(rows => { if (live) setCaptures([...rows, { at: nowIso, decisions: current.decisions }]); });
    return () => { live = false; };
  }, [open, runId, farmerId, nowIso, current]);

  const rows = captures ? whatIfStarts(captures) : [];
  return (
    <details className="compare what-if" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary><strong>What if the cutoffs were different?</strong></summary>
      <p>
        Each action starts at the first forecast capture where its score is above its cutoff.
        This table re-applies that rule to the scores recorded in this replay up to {clock(nowIso)} IST.
        The cutoffs are illustrative demo choices, not calibrated settings.
      </p>
      {captures && (
        <table>
          <thead><tr><th scope="col">Cutoff</th>{AUDIENCES.map(a => <th scope="col" key={a}>{LABELS[a]}</th>)}</tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.cutoff}>
                <th scope="row">Above {Math.round(r.cutoff * 100)}%</th>
                {AUDIENCES.map(a => (
                  <td key={a} className={r.current.includes(a) ? "what-if-current" : undefined}>
                    {r.starts[a] ? clock(r.starts[a]) : "Not yet"}
                    {r.current.includes(a) && <small> · used now</small>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <small>Farmer uses the selected farmer's crop score; shelter and volunteers use the zone air score. "Not yet" means no capture so far crossed that cutoff.</small>
    </details>
  );
}

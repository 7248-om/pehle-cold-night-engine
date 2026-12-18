import { useEffect, useState } from "react";
import { fetchDecisions } from "./apiClient.js";
import { capturesBefore } from "./cutoffLadder.js";

// Decisions recorded at each forecast capture up to the current replay time, plus the current one.
// Read-only: it never asks for a time later than the clock, so it cannot show the future.
export function useCaptures(runId, farmerId, current, enabled = true) {
  const [captures, setCaptures] = useState(null);
  const nowIso = current?.as_of;
  useEffect(() => {
    if (!enabled || !runId || !current) { setCaptures(null); return undefined; }
    let live = true;
    Promise.all(capturesBefore(nowIso).map(at => fetchDecisions(runId, { asOf: at, farmerId })
      .then(d => ({ at, decisions: d.decisions })).catch(() => null)))
      .then(rows => {
        if (!live) return;
        // Label the current scores by the forecast they came from, so 05:00 does not repeat the 03:00 capture.
        const at = current.forecast_at ?? nowIso;
        const earlier = rows.filter(r => r && Date.parse(r.at) !== Date.parse(at));
        setCaptures([...earlier, { at, decisions: current.decisions }]);
      });
    return () => { live = false; };
  }, [enabled, runId, farmerId, nowIso, current]);
  return captures;
}

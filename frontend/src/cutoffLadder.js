// One axis, three cutoffs, the scores from each forecast capture.
// Shows why the farmer acts first and volunteers last. Scores are model agreement, not frost probability.
import { AUDIENCES, captureScores } from "./whatIf.js";

export function cutoffLadder(captures) {
  const points = captureScores(captures);
  const latest = points.at(-1);
  if (!latest) return [];
  return AUDIENCES.filter(a => typeof latest.cutoffs[a] === "number").map(audience => {
    const cutoff = latest.cutoffs[audience];
    const marks = points
      .filter(p => typeof p.scores[audience] === "number")
      .map(p => ({ at: p.at, score: p.scores[audience], above: p.scores[audience] > cutoff }));
    return { audience, cutoff, marks, firstAbove: marks.find(m => m.above)?.at ?? null, latest: marks.at(-1) ?? null };
  });
}

// Captures to fetch for a replay time: every scheduled capture strictly before it.
export const CAPTURES = ["2026-01-14T21:00:00+05:30", "2026-01-15T00:00:00+05:30", "2026-01-15T03:00:00+05:30"];
export const capturesBefore = iso => CAPTURES.filter(at => Date.parse(at) < Date.parse(iso));

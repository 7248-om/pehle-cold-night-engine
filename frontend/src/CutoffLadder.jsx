import React from "react";
import { cutoffLadder } from "./cutoffLadder.js";
import { AudienceTag } from "./ui/index.jsx";
import { clockIst } from "./format.js";

const pct = v => `${Math.round(v * 1000) / 10}%`;
const AXIS = [0, 0.25, 0.5, 0.75, 1];

// One 0–100% axis per audience with its cutoff and the score at each capture.
// The latest capture is solid; earlier ones are faded, so the climb overnight is visible.
export default function CutoffLadder({ captures }) {
  const rows = captures ? cutoffLadder(captures) : [];
  if (!captures) return <div className="skeleton"><div className="skeleton-block" /></div>;
  if (!rows.length) return null;
  return (
    <div className="ladder">
      <div className="ladder-axis" aria-hidden="true">
        {AXIS.map(a => <span key={a} style={{ left: `${a * 100}%` }}>{a * 100}%</span>)}
      </div>
      {rows.map(row => (
        <div className="ladder-row" data-audience={row.audience} key={row.audience}>
          <AudienceTag audience={row.audience} />
          <div className="ladder-track" style={{ "--cut": `${row.cutoff * 100}%` }} role="img"
            aria-label={`${row.audience} cutoff ${pct(row.cutoff)}. Scores: ` +
              row.marks.map(m => `${clockIst(m.at)} ${pct(m.score)}${m.above ? " above" : " not above"}`).join(", ")}>
            <div className="ladder-cut" style={{ left: `${row.cutoff * 100}%` }}><span>cutoff {pct(row.cutoff)}</span></div>
            {row.marks.map((m, i) => (
              <span key={m.at} className="ladder-mark" data-latest={i === row.marks.length - 1 ? "true" : "false"}
                style={{ left: `${Math.min(97, Math.max(3, m.score * 100))}%` }} aria-hidden="true">
                {clockIst(m.at).slice(0, 2)}
              </span>
            ))}
          </div>
          <p>
            {row.firstAbove
              ? <>Above its cutoff from the <strong>{clockIst(row.firstAbove)} IST</strong> capture.</>
              : <>Not above its cutoff yet{row.latest ? <> · now {pct(row.latest.score)}</> : null}.</>}
          </p>
        </div>
      ))}
      <p className="ladder-legend">
        Dots are labelled with the capture hour (21, 00, 03). The shaded part of each bar is above the cutoff.
        Scores are model agreement in a simulated forecast, not frost probabilities.
      </p>
    </div>
  );
}

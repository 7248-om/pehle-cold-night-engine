import React, { useLayoutEffect, useRef, useState } from "react";
import { buildTimeline } from "./timeline.js";

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const at = iso => clock.format(new Date(String(iso).replace(/(\.\d{3})\d+/, "$1")));
// Axis labels stay inside the track at either end.
const shift = pct => (pct === 0 ? "0" : pct === 100 ? "-100%" : "-50%");

export default function NightTimeline({ forecast, dashboard, dispatch }) {
  const ref = useRef(null);
  const [trackPx, setTrackPx] = useState(600);
  const { lanes, ticks, now } = buildTimeline({ forecast, dashboard, dispatch }, { trackPx });
  const shown = lanes.length > 0;
  // Re-attach when the section first appears; it renders nothing until a lane exists.
  useLayoutEffect(() => {
    const track = ref.current?.querySelector(".tl-track");
    if (!track || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setTrackPx(Math.max(200, Math.round(entry.contentRect.width))));
    observer.observe(track);
    return () => observer.disconnect();
  }, [shown]);
  if (!shown) return null;
  return (
    <section className="timeline" aria-labelledby="timeline-title" ref={ref}>
      <h3 id="timeline-title">The night so far</h3>
      {lanes.map(lane => {
        const levels = Math.max(1, ...lane.marks.map(m => m.level + 1));
        return (
          <div className="tl-lane" key={lane.id}>
            <div className="tl-label">{lane.label}</div>
            <div className="tl-track" style={{ height: `${1.4 + levels * 1.15}rem` }}>
              {lane.window && (
                <div className="tl-window" title="Action window"
                  style={{ left: `${lane.window.from}%`, width: `${lane.window.to - lane.window.from}%` }} />
              )}
              {now !== null && <div className="tl-now" style={{ left: `${now}%` }} aria-hidden="true" />}
              <ul>
                {lane.marks.length === 0 && <li className="tl-empty">Not started</li>}
                {lane.marks.map(m => (
                  <li key={m.kind + m.at} className="tl-mark" data-kind={m.kind} data-side={m.side}
                    style={{ left: `${m.pct}%`, top: `${m.level * 1.15}rem` }}
                    title={m.names ? m.names.join(", ") : undefined}>
                    <span className="tl-dot" aria-hidden="true" />
                    <span>{m.label} <span className="tl-time">{at(m.at)}</span></span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        );
      })}
      <div className="tl-lane tl-axis" aria-hidden="true">
        <div className="tl-label" />
        <div className="tl-track">
          {ticks.map(t => <span key={t.label} style={{ left: `${t.pct}%`, transform: `translateX(${shift(t.pct)})` }}>{t.label}</span>)}
        </div>
      </div>
      <small>Shaded bars are action windows. Simulated replay events; no messages were delivered.</small>
    </section>
  );
}

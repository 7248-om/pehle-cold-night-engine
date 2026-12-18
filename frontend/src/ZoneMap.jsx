import React, { useLayoutEffect, useRef, useState } from "react";
import { blanketPlan } from "./blanketPlan.js";
import { routeLabel, zoneMap } from "./zoneMap.js";

const RISK_FILL = { High: "#fecaca", Moderate: "#fde68a", Low: "#d1fae5" };
const RISK_STROKE = { High: "#b91c1c", Moderate: "#b45309", Low: "#15803d" };

// Schematic map of the fictional community: zones, collection points and bundle routes.
export default function ZoneMap({ dispatch, forecast }) {
  const box = useRef(null);
  const [width, setWidth] = useState(600);
  useLayoutEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(300, Math.round(entry.contentRect.width))));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [Boolean(dispatch)]);

  if (!dispatch?.zones?.length) return null;
  const narrow = width < 480;
  const height = narrow ? 120 * dispatch.zones.length + 40 : 280;
  const plan = forecast ? blanketPlan(dispatch, forecast) : null;
  const map = zoneMap(dispatch, plan, { width, height, vertical: narrow });

  return (
    <section className="zone-map" ref={box} aria-labelledby="zone-map-title">
      <h3 id="zone-map-title">Zone map <small>· schematic, not to scale</small></h3>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label={`Schematic map of ${map.zones.length} fictional zones with ${map.arrows.length} blanket bundles`}>
        <defs>
          <marker id="zm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#334155" />
          </marker>
        </defs>
        <text x="12" y="20" fontSize="11" fill="#475569">{narrow ? "N ↑" : "W ← → E"}</text>
        {map.arrows.filter(a => a.control).map(a => {
          // Quadratic curve from the collection point, bowing out, ending at the zone circle's edge.
          const c = a.control;
          const dx = a.to.x - c.x, dy = a.to.y - c.y, len = Math.hypot(dx, dy) || 1;
          const end = { x: a.to.x - dx / len * 32, y: a.to.y - dy / len * 32 };
          const apex = { x: 0.25 * a.from.x + 0.5 * c.x + 0.25 * end.x, y: 0.25 * a.from.y + 0.5 * c.y + 0.25 * end.y };
          return (
            <g key={a.id}>
              <path d={`M${a.from.x},${a.from.y} Q${c.x},${c.y} ${end.x},${end.y}`} fill="none" stroke="#334155" strokeWidth="2"
                strokeDasharray={a.status === "available" ? "6 5" : undefined} markerEnd="url(#zm-arrow)" />
              {!narrow && (
                <text x={apex.x} y={apex.y + 16} textAnchor="middle"
                  fontSize="11" fill="#0f172a" paintOrder="stroke" stroke="#f8fafc" strokeWidth="4">{routeLabel(a)} → {a.toName}</text>
              )}
            </g>
          );
        })}
        {map.zones.map(z => (
          <g key={z.id}>
            <circle cx={z.x} cy={z.y} r="30" fill={RISK_FILL[z.risk] ?? "#e2e8f0"} stroke={RISK_STROKE[z.risk] ?? "#64748b"} strokeWidth="2" />
            <text x={z.x} y={z.y - 38} textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f172a">{z.name}</text>
            <text x={z.x} y={z.y + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#0f172a">{z.risk ?? "—"}</text>
            {z.short != null && (
              <text x={z.x} y={z.y + 46} textAnchor="middle" fontSize="11" fill="#334155">
                {z.short > 0 ? `${z.short} blankets short` : "covered"}
              </text>
            )}
          </g>
        ))}
        {map.points.map(p => {
          const local = map.arrows.find(a => a.sameZone && a.pointId === p.id);
          // On phones every route is listed under its collection point instead of on the arrow.
          const away = narrow ? map.arrows.filter(a => !a.sameZone && a.pointId === p.id).map(a => `${routeLabel(a)} → ${a.toName}`) : [];
          return (
            <g key={p.id}>
              <rect x={p.x - 6} y={p.y - 6} width="12" height="12" fill="#0f766e" />
              {[p.name, ...(local ? [routeLabel(local), `stay in ${local.toName}`] : []), ...away].map((line, i) => {
                // Keep each line inside the drawing: right-align lines that would run past the edge.
                const fits = p.x + 10 + line.length * 6.4 <= width - 4;
                return (
                  <text key={i} x={fits ? p.x + 10 : width - 4} y={p.y + 4 + i * 14} textAnchor={fits ? "start" : "end"}
                    fontSize="11" fill={i ? "#334155" : "#0f172a"} paintOrder="stroke" stroke="#f8fafc" strokeWidth="4">{line}</text>
                );
              })}
            </g>
          );
        })}
      </svg>
      <p className="zone-map-key">
        Circles are fictional zones, with risk written inside, ordered {narrow ? "north to south" : "west to east"}. Squares are collection points.
        Curved arrows are blanket bundles going to another zone: dashed = planned, solid = reserved or picked up.
        Bundles for the point's own zone are listed under it. Not to scale.
      </p>
    </section>
  );
}

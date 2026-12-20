import React, { useId, useState } from "react";
import { mapPlots } from "./farmCompare.js";
import { CROP_META, formatTime12 } from "./copy.js";
import { useLang } from "./langContext.jsx";

const POSITION = { low: ["Low ground", "निचला खेत"], middle: ["Middle", "बीच का खेत"], high: ["High ground", "ऊँचा खेत"] };
const TASK = { irrigate: ["Run the pump", "पंप चलाएँ"], cover: ["Cover the crop", "फसल ढकें"] };
const REASON = { no_window: ["No frost expected", "पाला नहीं"], too_late: ["Too late to start", "देर हो गई"],
  no_resources: ["Not enough people or pump time", "लोग या पंप समय कम"] };

// B01: a synthetic sketch of Sita's three plots. The list below carries the same facts.
export default function FarmMap({ fields, plan }) {
  const { lang, nameOf, words, live } = useLang();
  const titleId = useId();
  const pick = pair => pair?.[lang === "en" ? 0 : 1];
  const plots = mapPlots(fields, plan);
  const [selected, select] = useState(plots[0]?.id);
  const current = plots.find(p => p.id === selected) ?? plots[0];
  if (!current) return null;
  const describe = p => [
    `${nameOf(p.id)} · ${CROP_META[p.crop]?.[lang === "en" ? "en" : "hi"] ?? p.crop}`,
    pick(POSITION[p.position]),
    words(p.models),
    p.task ? pick(TASK[p.task]) : pick(REASON[p.reason]) ?? (lang === "en" ? "No action" : "कोई काम नहीं"),
  ].join(" · ");
  return <section className="card farm-map" aria-labelledby={titleId}>
    <h3 id={titleId}>{lang === "en" ? "Farm layout" : "खेतों का नक्शा"} <span className="tag">{live ? lang === "en" ? "Sketch, not a survey map" : "केवल रेखाचित्र, असली नक्शा नहीं"
      : lang === "en" ? "Synthetic layout" : "काल्पनिक नक्शा"}</span></h3>
    <svg viewBox="0 0 400 190" width="100%" aria-hidden="true" className="fm-svg">
      <path d="M0 185 L400 40 L400 0 L0 0 Z" fill="#eef3f8" />
      <path d="M0 185 L400 40" stroke="#94a3b8" strokeDasharray="4 4" />
      {plots.map(p => <g key={p.id} onClick={() => select(p.id)} className="fm-plot" data-selected={p.id === current.id}>
        <rect x={p.x} y={p.y} width={p.width ?? 100} height="46" rx="6"
          fill={p.task ? "#d1fae5" : p.atRisk ? "#fde68a" : "#f1f5f9"}
          stroke={p.id === current.id ? "#0f172a" : "#64748b"} strokeWidth={p.id === current.id ? 3 : 1} />
        <text x={p.x + (p.width ?? 100) / 2} y={p.y + 20} textAnchor="middle" fontWeight="700">{live ? "" : p.id + " "}{CROP_META[p.crop]?.icon}</text>
        <text x={p.x + (p.width ?? 100) / 2} y={p.y + 37} textAnchor="middle" fontSize="11">{!live ? pick(POSITION[p.position]) : (p.width ?? 100) < 80 ? "" : nameOf(p.id).length > 14 ? nameOf(p.id).slice(0, 13) + "…" : nameOf(p.id)}</text>
      </g>)}
    </svg>
    <ul className="fm-list" aria-label={lang === "en" ? "Fields" : "खेत"}>
      {plots.map(p => <li key={p.id}>
        <button type="button" aria-pressed={p.id === current.id} onClick={() => select(p.id)}>{describe(p)}</button>
      </li>)}
    </ul>
    <p role="status" data-testid="farm-map-detail">
      {describe(current)}{current.frostFrom ? ` · ${lang === "en" ? "frost from" : "पाला"} ${formatTime12(current.frostFrom)}` : ""}
    </p>
  </section>;
}

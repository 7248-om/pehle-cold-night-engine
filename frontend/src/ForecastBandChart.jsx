import React, { useLayoutEffect, useRef, useState } from "react";
import { MODEL_STYLES, modelLabel, spreadLabels } from "./chartLayout.js";
import GlossaryTerm from "./GlossaryTerm.jsx";

const styleFor = name => MODEL_STYLES[name] ?? { color: "#334155", dash: "" };

const AUDIENCE_COLORS = {
  farmer: "#15803d",
  shelter: "#b45309",
  volunteer: "#b91c1c",
};

function formatHourShort(iso) {
  const dt = new Date(iso);
  return dt.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export default function ForecastBandChart({ data }) {
  // Draw at the real on-screen width so text keeps its size on phones.
  const box = useRef(null);
  const [width, setWidth] = useState(760);
  useLayoutEffect(() => {
    if (!box.current || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(300, Math.round(entry.contentRect.width))));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [Boolean(data?.hourly)]);

  if (!data || !data.hourly) {
    return null;
  }

  const modelEntries = Object.entries(data.hourly);
  const allHours = Array.from(
    new Set(modelEntries.flatMap(([, rows]) => rows.map((row) => row.hour)))
  ).sort();

  if (allHours.length === 0) {
    return <p>No hourly forecast points available for this tick.</p>;
  }

  const timeline = Array.from(new Set([...allHours,
    ...data.decisions.map(d => d.first_crossing).filter(Boolean)])).sort();
  const first = Date.parse(timeline[0]);
  const span = Date.parse(timeline.at(-1)) - first;
  const narrow = width < 520;
  const height = narrow ? 240 : 270;
  // Threshold labels live in the right margin, clear of the model lines.
  const pad = { top: 24, right: narrow ? 74 : 104, bottom: 42, left: narrow ? 34 : 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const temps = [
    ...modelEntries.flatMap(([, rows]) => rows.flatMap((r) => [r.effective_c, r.temp_2m_c])),
    data.damage_threshold_c,
    data.zone_threshold_c,
  ].filter((v) => typeof v === "number");

  const minY = Math.floor(Math.min(...temps) - 1);
  const maxY = Math.ceil(Math.max(...temps) + 1);
  const ySpan = Math.max(1, maxY - minY);

  const xForTime = hour => pad.left + plotW * (span ? (Date.parse(hour) - first) / span : 0.5);
  const xForIndex = idx => xForTime(allHours[idx]);
  const yForTemp = (temp) => pad.top + ((maxY - temp) / ySpan) * plotH;

  const bandPoints = allHours.map((hour, idx) => {
    const values = modelEntries
      .map(([, rows]) => rows.find((r) => r.hour === hour)?.effective_c)
      .filter((v) => typeof v === "number");
    const low = Math.min(...values);
    const high = Math.max(...values);
    return { hour, idx, low, high, x: xForIndex(idx) };
  });

  const areaPath =
    bandPoints.length > 1
      ? [
          `M ${bandPoints[0].x} ${yForTemp(bandPoints[0].high)}`,
          ...bandPoints.slice(1).map((p) => `L ${p.x} ${yForTemp(p.high)}`),
          ...bandPoints
            .slice()
            .reverse()
            .map((p) => `L ${p.x} ${yForTemp(p.low)}`),
          "Z",
        ].join(" ")
      : "";

  const yTicks = [];
  for (let t = minY; t <= maxY; t += Math.max(1, Math.round(ySpan / 5))) {
    yTicks.push(t);
  }

  return (
    <div ref={box} style={{ marginTop: "1rem", marginBottom: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.5rem" }}>
        <strong>Shared Forecast &amp; <GlossaryTerm term="effective leaf temperature">Effective Leaf-Temp</GlossaryTerm> Band (°C)</strong>
        <span style={{ fontSize: "0.85rem", color: "#475569" }}>
          Overnight band: [{data.uncertainty_band_c[0]}°C, {data.uncertainty_band_c[1]}°C] · {data.uncertainty_source}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width} height={height}
        style={{ display: "block", maxWidth: "100%", height: "auto", background: "#f8fafc", borderRadius: 10, border: "1px solid #e2e8f0" }}
        role="img"
        aria-label="Shared forecast uncertainty band and audience decision markers"
      >
        {yTicks.map((temp) => {
          const y = yForTemp(temp);
          return (
            <g key={temp}>
              <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="#e2e8f0" strokeWidth="1" />
              <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#64748b">
                {temp}°
              </text>
            </g>
          );
        })}

        {timeline.filter((_, i) => !narrow || i % 2 === 0 || i === timeline.length - 1).map(hour => (
          <text
            key={hour}
            x={xForTime(hour)}
            y={height - 14}
            textAnchor="middle"
            fontSize="11"
            fill="#475569"
          >
            {formatHourShort(hour)}
          </text>
        ))}

        {/* Crop and Zone Threshold Lines, labelled in the right margin */}
        {(() => {
          const lines = [
            { key: "crop", temp: data.damage_threshold_c, color: "#15803d", dash: "6 4", label: `Crop ${data.damage_threshold_c}°C` },
            { key: "zone", temp: data.zone_threshold_c, color: "#b45309", dash: "3 4", label: `Air cutoff ${data.zone_threshold_c}°C` },
          ].filter(l => typeof l.temp === "number");
          const ys = spreadLabels(lines.map(l => yForTemp(l.temp)), 14, pad.top, height - pad.bottom);
          return lines.map((l, i) => (
            <g key={l.key}>
              <line x1={pad.left} y1={yForTemp(l.temp)} x2={width - pad.right} y2={yForTemp(l.temp)}
                stroke={l.color} strokeDasharray={l.dash} strokeWidth="1.5" />
              <text x={width - pad.right + 6} y={ys[i] + 4} fontSize="11" fill={l.color} fontWeight="600">
                {narrow ? l.label.replace("Air cutoff", "Air") : l.label}
              </text>
            </g>
          ));
        })()}

        {/* Shared Uncertainty Band */}
        {areaPath && <path d={areaPath} fill="#0ea5e9" fillOpacity="0.16" />}

        {/* Individual Model Curves */}
        {modelEntries.map(([modelName, rows]) => {
          const pts = rows
            .map((row) => {
              const idx = allHours.indexOf(row.hour);
              return idx >= 0 ? `${xForIndex(idx)},${yForTemp(row.effective_c)}` : null;
            })
            .filter(Boolean)
            .join(" ");
          return (
            <polyline
              key={modelName}
              fill="none"
              stroke={styleFor(modelName).color}
              strokeDasharray={styleFor(modelName).dash || undefined}
              strokeWidth="2.25"
              points={pts}
            />
          );
        })}

        {/* Audience First Crossing Markers along timeline */}
        {(data.decisions || []).map((d, dIdx) => {
          if (!d.first_crossing) return null;
          const x = xForTime(d.first_crossing);
          const color = AUDIENCE_COLORS[d.audience] || "#0f172a";
          return (
            <g key={d.audience}>
              <line x1={x} y1={pad.top} x2={x} y2={height - pad.bottom} stroke={color} strokeWidth="1.5" strokeDasharray="2 3" />
              <circle cx={x} cy={pad.top + 8 + dIdx * 14} r="5" fill={color} />
              <text x={x > width - pad.right - 90 ? x - 8 : x + 8} textAnchor={x > width - pad.right - 90 ? "end" : "start"}
                y={pad.top + 12 + dIdx * 14} fontSize="11" fontWeight="600" fill={color}>
                {d.audience}: {formatHourShort(d.first_crossing)}
              </text>
            </g>
          );
        })}
      </svg>

      <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", marginTop: "0.5rem", fontSize: "0.82rem", color: "#334155" }}>
        {modelEntries.map(([name]) => (
          <span key={name} style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
            <svg width="26" height="10" aria-hidden="true">
              <line x1="1" y1="5" x2="25" y2="5" stroke={styleFor(name).color} strokeWidth="2.25"
                strokeDasharray={styleFor(name).dash || undefined} />
            </svg>
            {modelLabel(name)}
          </span>
        ))}
        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
          <span style={{ width: 12, height: 10, background: "rgba(14, 165, 233, 0.25)", display: "inline-block" }} />
          model spread band
        </span>
      </div>
    </div>
  );
}

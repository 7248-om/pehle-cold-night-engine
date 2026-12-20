import React, { useId } from "react";
import { useLang } from "./langContext.jsx";
import { hour } from "./fieldPlan.js";

export default function FieldNightChart({ field, asOf }) {
  const { lang, t, live } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const uid = useId().replace(/[^\w-]/g, ""); // several farms can each show a chart
  const rows = field.hourly;
  const threshold = r => field.t_crit_c + r.margin_c;
  const values = rows.flatMap(r => [r.air_c, r.field_c, threshold(r)]);
  const low = Math.floor(Math.min(...values)), high = Math.ceil(Math.max(...values)) + 1;
  const start = Date.parse(rows[0].hour.slice(0,10) + "T00:00:00+05:30")
    + (hour(rows[0].hour) >= "18:00" ? 21 : -3) * 3600000;
  const x = iso => 32 + 36 * (Date.parse(iso) - start) / 3600000;
  const y = v => 150 - (v-low)*120/(high-low);
  const line = fn => rows.map(r => x(r.hour)+","+y(fn(r))).join(" ");
  const run = field.run;
  const last = rows[rows.length - 1].hour;
  const end = start + 10 * 3600000;
  const gap = Date.parse(last) < end;
  const now = asOf && Date.parse(asOf) >= start && Date.parse(asOf) <= end ? x(asOf) : null;
  return <>
    <svg viewBox="0 0 420 200" role="img" aria-labelledby={`${uid}-title ${uid}-desc`} width="100%">
      <title id={uid + "-title"}>{t("fieldLabel", { id: field.field_id })} {say("temperature estimates in °C", "का अनुमानित तापमान, °C में")}</title>
      <desc id={uid + "-desc"}>{say("Blue air and green field curves. Dashed crop cutoff. Stripes show estimated frost hours. Filled dots are forecast hours, open dots are interpolated. The grey area after the last forecast hour is unknown. A purple line marks the time now. Times in IST.",
        "नीली रेखा हवा, हरी रेखा खेत। कटी रेखा फसल की सीमा। धारियाँ पाले के अनुमानित घंटे। भरे बिंदु पूर्वानुमान के घंटे, खाली बिंदु बीच का अनुमान। आख़िरी घंटे के बाद का पता नहीं। बैंगनी रेखा अभी का समय। समय भारतीय है।")}</desc>
      <defs><pattern id={uid + "-cold"} width="7" height="7" patternUnits="userSpaceOnUse">
        <path d="M0 7L7 0" stroke="#b6c6db" strokeWidth="2"/></pattern></defs>
      {field.windows.map(w => <rect key={w.from} x={x(w.from)} width={x(w.to)-x(w.from)+36} y="25" height="130" fill={`url(#${uid}-cold)`}/>)}
      {gap && <g data-testid="no-forecast"><rect x={x(last)} width={392 - x(last)} y="25" height="130" fill="#f1f5f9"/>
        <text x={(x(last) + 392) / 2} y="40" textAnchor="middle" fontSize="11">{say("No forecast", "पूर्वानुमान नहीं")}</text></g>}
      {[low, high, 0].filter((v,i,a)=>v>=low && v<=high && a.indexOf(v)===i).map(v=>
        <g key={v}><path d={"M32 "+y(v)+"h360"} stroke="#cbd5e1"/><text x="2" y={y(v)+5}>{v}°</text></g>)}
      <g strokeWidth="3" fill="none">
        <polyline points={line(r=>r.air_c)} stroke="#1d4ed8"/>
        <polyline points={line(r=>r.field_c)} stroke="#047857"/>
        <polyline points={line(threshold)} stroke="#9a3412" strokeDasharray="5 4"/>
        {run && <path d={"M"+x(run.start)+" 8v9H"+x(run.stop)+"V8"} stroke="#0f172a"/>}
      </g>
      {rows.filter(r => !r.interpolated).map(r => <circle key={r.hour} cx={x(r.hour)} cy={y(r.field_c)} r="4" fill="#047857" />)}
      {rows.filter(r => r.interpolated).map(r => <circle key={r.hour} cx={x(r.hour)} cy={y(r.field_c)} r="3" fill="#fff" stroke="#047857" />)}
      {now != null && <g data-testid="chart-now"><path d={"M"+now+" 22V158"} stroke="#7c3aed" strokeWidth="2"/>
        <text x={now} y="18" textAnchor="middle" fontSize="11" fill="#5b21b6">{say("Now", "अभी")}</text></g>}
      {[21,23,1,3,5,7].map((h,i)=><text key={h} textAnchor="middle" x={32+i*72} y="183">{String(h).padStart(2,"0")}:00</text>)}
    </svg>
    <p className="fp-legend"><span><b style={{ color: "#1d4ed8" }}>━</b> {say("Air", "हवा")}</span><span><b style={{ color: "#047857" }}>━</b> {say("Your field", "आपका खेत")}</span>
      <span><b style={{ color: "#9a3412" }}>┅</b> {say("Crop limit", "फसल की सीमा")}</span><span>{say("▨ Frost hours", "▨ पाले के घंटे")}</span><span>{say("⎴ Pump run", "⎴ पंप चलेगा")}</span>
      <span>{say("● forecast hour · ○ interpolated", "● पूर्वानुमान का घंटा · ○ बीच का अनुमान")}</span>{gap && <span>░ {say(`no forecast after ${hour(last)}`, `${hour(last)} के बाद पूर्वानुमान नहीं`)}</span>}{now != null && <span><b style={{ color: "#7c3aed" }}>│</b> {live ? say("now", "अभी") : say("replay time", "डेमो का समय")}</span>}</p>
    <details><summary>{say("Show as table", "तालिका में देखें")}</summary>
      <table><caption>{say("Model medians in °C · * interpolated", "मॉडलों का बीच का मान, °C · * बीच का अनुमान")}</caption>
        <thead><tr>{["IST", say("Air", "हवा"), say("Field", "खेत"), say("Cutoff", "सीमा")].map(v=><th key={v}>{v}</th>)}</tr></thead>
        <tbody>{rows.map(r=><tr key={r.hour}><th scope="row">{hour(r.hour)}{r.interpolated?"*":""}</th>
          {[r.air_c,r.field_c,threshold(r)].map((n,i)=><td key={i}>{n.toFixed(2)}</td>)}</tr>)}</tbody>
      </table>
    </details>
  </>;
}

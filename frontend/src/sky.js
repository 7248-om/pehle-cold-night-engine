// How far the replay is through the night, as a sky colour for the header.
// 21:00 is deep night, 05:00 is dawn. Pure display; it says nothing about the weather.
import { NIGHT_END, NIGHT_START } from "./timeline.js";

const STOPS = [
  { at: 0, top: "#071521", bottom: "#0d2a3a" },
  { at: 0.5, top: "#0a1d33", bottom: "#1d2f4f" },
  { at: 0.8, top: "#1d2f4f", bottom: "#7c3a52" },
  { at: 1, top: "#3b3f6b", bottom: "#e9884a" },
];

export function nightProgress(iso, start = NIGHT_START, end = NIGHT_END) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return 0;
  const p = (t - Date.parse(start)) / (Date.parse(end) - Date.parse(start));
  return Math.min(1, Math.max(0, p));
}

const hex = n => Math.round(n).toString(16).padStart(2, "0");
export function mix(a, b, t) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16));
  return "#" + pa.map((v, i) => hex(v + (pb[i] - v) * t)).join("");
}

export function skyFor(iso) {
  const p = nightProgress(iso);
  const i = Math.max(0, STOPS.findIndex(s => s.at >= p) - 1);
  const [from, to] = [STOPS[i], STOPS[Math.min(i + 1, STOPS.length - 1)]];
  const t = to.at === from.at ? 0 : (p - from.at) / (to.at - from.at);
  const phase = p >= 1 ? "Dawn" : p >= 0.75 ? "Before dawn" : p >= 0.375 ? "Deep night" : p > 0 ? "Night" : "Evening";
  return { progress: p, phase, top: mix(from.top, to.top, t), bottom: mix(from.bottom, to.bottom, t) };
}

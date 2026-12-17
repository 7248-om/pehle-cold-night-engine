// Lay out the replayed night (21:00 to 05:00 IST) as lanes of positioned marks.
export const NIGHT_START = "2026-01-14T21:00:00+05:30";
export const NIGHT_END = "2026-01-15T05:00:00+05:30";
const MIN_GAP = 9; // percent of the width one label needs before the next can share its row
const LEVELS = 3;

const ACTIONS = { farmer: "Farmer crop advice", shelter: "Shelter supplies", volunteer: "Volunteer blankets" };
const ALERT_STEPS = [
  ["send_time", "sent", "sent"],
  ["reminded_at", "reminded", "reminded"],
  ["notified_at", "flagged", "flagged"],
  ["confirmed_at", "confirmed", "confirmed"],
];

// Some backends send microseconds; Date.parse needs at most milliseconds.
const parse = iso => Date.parse(String(iso).replace(/(\.\d{3})\d+/, "$1"));

export function placeLabels(marks) {
  const lastAt = Array(LEVELS).fill(-Infinity);
  return [...marks].sort((a, b) => a.pct - b.pct || a.label.localeCompare(b.label)).map(mark => {
    let level = lastAt.findIndex(pct => mark.pct - pct >= MIN_GAP);
    if (level < 0) level = lastAt.indexOf(Math.min(...lastAt));
    lastAt[level] = mark.pct;
    return { ...mark, level };
  });
}

export function buildTimeline({ forecast, dashboard, dispatch }, start = NIGHT_START, end = NIGHT_END) {
  const t0 = parse(start), span = parse(end) - t0;
  const pct = iso => {
    if (!iso) return null;
    const value = (parse(iso) - t0) / span * 100;
    return Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value * 10) / 10 : null;
  };
  const lanes = [];

  for (const d of forecast?.decisions ?? []) {
    if (!ACTIONS[d.audience]) continue;
    const at = pct(d.first_crossing);
    const window = d.action_window && {
      from: pct(d.action_window.start) ?? 0,
      to: pct(d.action_window.end) ?? 100,
    };
    lanes.push({
      id: d.audience,
      label: ACTIONS[d.audience],
      window: window && window.to > window.from ? window : null,
      marks: placeLabels(at === null ? [] : [{ kind: "crossing", at: d.first_crossing, pct: at, label: "starts" }]),
    });
  }

  const counts = new Map();
  for (const row of dashboard?.alert_events ?? []) {
    for (const [field, kind, word] of ALERT_STEPS) {
      const at = pct(row[field]);
      if (at === null) continue;
      const key = kind + "|" + row[field];
      const entry = counts.get(key) ?? { kind, at: row[field], pct: at, word, names: [] };
      entry.names.push(row.name ?? row.farmer_id);
      counts.set(key, entry);
    }
  }
  if (counts.size) {
    lanes.push({
      id: "alerts",
      label: "Farmer alerts",
      window: null,
      marks: placeLabels([...counts.values()].map(({ word, ...m }) => ({ ...m, label: `${m.names.length} ${word}` }))),
    });
  }

  const dispatchMarks = (dispatch?.events ?? [])
    .map(e => ({ kind: e.event, at: e.timestamp, pct: pct(e.timestamp), label: `${e.entity_id} ${e.event.replace("_", " ")}` }))
    .filter(m => m.pct !== null);
  if (dispatchMarks.length) lanes.push({ id: "dispatch", label: "Bundles", window: null, marks: placeLabels(dispatchMarks) });

  const ticks = [];
  for (let h = 0; h <= 8; h += 2) {
    const at = new Date(t0 + h * 3600e3);
    ticks.push({ pct: h / 8 * 100, label: at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) });
  }
  return { lanes, ticks, now: pct(forecast?.as_of) };
}

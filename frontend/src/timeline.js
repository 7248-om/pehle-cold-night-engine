// Lay out the replayed night (21:00 to 05:00 IST) as lanes of positioned marks.
export const NIGHT_START = "2026-01-14T21:00:00+05:30";
export const NIGHT_END = "2026-01-15T05:00:00+05:30";
const LEVELS = 4;
const CHAR_PX = 6.6, DOT_PX = 22, GAP_PX = 8;

const ACTIONS = { farmer: "Farmer crop advice", shelter: "Shelter supplies", volunteer: "Volunteer blankets" };
const ALERT_STEPS = [
  ["send_time", "sent", "sent"],
  ["reminded_at", "reminded", "reminded"],
  ["notified_at", "flagged", "flagged"],
  ["confirmed_at", "confirmed", "confirmed"],
];

// Some backends send microseconds; Date.parse needs at most milliseconds.
const parse = iso => Date.parse(String(iso).replace(/(\.\d{3})\d+/, "$1"));

// The dot sits on the time. Its label runs to the right unless that would leave the track.
export const side = (pct, width) => (pct + width <= 100 || pct - width < 0 ? "after" : "before");
export const span = (pct, width) => {
  const left = side(pct, width) === "after" ? pct : pct - width;
  return { left, right: left + width };
};

// Estimated label width in percent of a track trackPx wide, including the time text.
export const labelWidth = (mark, trackPx) => ((mark.label.length + 6) * CHAR_PX + DOT_PX + GAP_PX) / trackPx * 100;

// Put each label on the first row where its span does not overlap the previous label's span.
export function placeLabels(marks, trackPx = 600) {
  const rowEnd = Array(LEVELS).fill(-Infinity);
  return [...marks].sort((a, b) => a.pct - b.pct || a.label.localeCompare(b.label)).map(mark => {
    const width = labelWidth(mark, trackPx);
    const { left, right } = span(mark.pct, width);
    let level = rowEnd.findIndex(end => left >= end);
    if (level < 0) level = rowEnd.indexOf(Math.min(...rowEnd));
    rowEnd[level] = right;
    return { ...mark, level, side: side(mark.pct, width) };
  });
}

export function buildTimeline({ forecast, dashboard, dispatch }, { trackPx = 600, start = NIGHT_START, end = NIGHT_END } = {}) {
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
      marks: placeLabels(at === null ? [] : [{ kind: "crossing", at: d.first_crossing, pct: at, label: "starts" }], trackPx),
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
      marks: placeLabels([...counts.values()].map(({ word, ...m }) => ({ ...m, label: `${m.names.length} ${word}` })), trackPx),
    });
  }

  const dispatchMarks = (dispatch?.events ?? [])
    .map(e => ({ kind: e.event, at: e.timestamp, pct: pct(e.timestamp), label: `${e.entity_id} ${e.event.replace("_", " ")}` }))
    .filter(m => m.pct !== null);
  if (dispatchMarks.length) lanes.push({ id: "dispatch", label: "Bundles", window: null, marks: placeLabels(dispatchMarks, trackPx) });

  const ticks = [];
  for (let h = 0; h <= 8; h += 2) {
    const at = new Date(t0 + h * 3600e3);
    ticks.push({ pct: h / 8 * 100, label: at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) });
  }
  return { lanes, ticks, now: pct(forecast?.as_of) };
}

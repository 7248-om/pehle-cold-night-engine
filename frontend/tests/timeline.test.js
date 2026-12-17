import test from "node:test";
import assert from "node:assert/strict";
import { buildTimeline, labelWidth, placeLabels, side, span } from "../src/timeline.js";

const decision = (audience, first_crossing, window) => ({
  audience, first_crossing, action_window: window && { start: window[0], end: window[1] },
});
const event = (name, extra) => ({ name, send_time: "2026-01-14T21:00:00+05:30", reminded_at: null,
  notified_at: null, confirmed_at: null, ...extra });
const data = {
  forecast: {
    as_of: "2026-01-15T05:00:00+05:30",
    decisions: [
      decision("farmer", "2026-01-14T21:00:00+05:30", ["2026-01-14T21:00:00+05:30", "2026-01-15T01:00:00+05:30"]),
      decision("shelter", "2026-01-15T00:00:00+05:30", ["2026-01-15T00:00:00+05:30", "2026-01-15T04:00:00+05:30"]),
      decision("volunteer", null, null),
    ],
  },
  dashboard: {
    alert_events: [
      event("Sita", { confirmed_at: "2026-01-14T21:16:00+05:30" }),
      event("Meena", { reminded_at: "2026-01-14T22:00:00+05:30", notified_at: "2026-01-15T00:00:00+05:30" }),
      event("Ravi", { reminded_at: "2026-01-14T22:00:00+05:30", notified_at: "2026-01-15T00:00:00+05:30" }),
    ],
  },
  dispatch: { events: [{ timestamp: "2026-01-14T21:30:00.000000Z", event: "picked_up", entity_id: "B1" }] },
};

test("action lanes place crossings and windows on the 21:00 to 05:00 scale", () => {
  const { lanes, ticks, now } = buildTimeline(data);
  const [farmer, shelter, volunteer] = lanes;
  assert.deepEqual(farmer.window, { from: 0, to: 50 });
  assert.equal(farmer.marks[0].pct, 0);
  assert.equal(shelter.marks[0].pct, 37.5);
  assert.deepEqual(volunteer.marks, []);
  assert.equal(volunteer.window, null);
  assert.deepEqual(ticks.map(t => t.label), ["21:00", "23:00", "01:00", "03:00", "05:00"]);
  assert.equal(now, 100);
});

test("alert events are counted per time and step", () => {
  const alerts = buildTimeline(data).lanes.find(l => l.id === "alerts");
  assert.deepEqual(alerts.marks.map(m => [m.label, m.pct]),
    [["3 sent", 0], ["1 confirmed", 3.3], ["2 reminded", 12.5], ["2 flagged", 37.5]]);
  assert.deepEqual(alerts.marks.find(m => m.kind === "flagged").names, ["Meena", "Ravi"]);
});

test("microsecond UTC dispatch times are placed in IST (21:30Z is 03:00 IST)", () => {
  const bundles = buildTimeline(data).lanes.find(l => l.id === "dispatch");
  assert.deepEqual(bundles.marks.map(m => [m.label, m.pct]), [["B1 picked up", 75]]);
});

test("labels whose estimated spans touch move to another row", () => {
  const marks = [[0, "8 sent"], [3.1, "1 confirmed"], [12.5, "7 reminded"], [37.5, "7 flagged"]]
    .map(([pct, label]) => ({ pct, label }));
  for (const trackPx of [600, 320]) {
    const placed = placeLabels(marks, trackPx);
    const spans = placed.map(m => ({ level: m.level, ...span(m.pct, labelWidth(m, trackPx)) }));
    for (const sp of spans) assert.ok(sp.left >= 0 && sp.right <= 100 + 1e-9, `${trackPx}px: label leaves the track`);
    for (let i = 0; i < spans.length; i++) {
      for (let j = i + 1; j < spans.length; j++) {
        const [a, b] = [spans[i], spans[j]];
        assert.ok(a.level !== b.level || a.right <= b.left || b.right <= a.left, `${trackPx}px: ${i} and ${j} overlap`);
      }
    }
  }
  assert.deepEqual(placeLabels(marks, 600).map(m => m.level), [0, 1, 2, 0]);
  assert.ok(placeLabels(marks, 320).every(m => m.side === "after"));
});

test("labels run right of their dot unless that leaves the track", () => {
  assert.equal(side(0, 30), "after");
  assert.equal(side(75, 20), "after");
  assert.equal(side(90, 20), "before");
  assert.deepEqual(span(90, 20), { left: 70, right: 90 });
});

test("events outside the night and missing data are left out", () => {
  const early = { ...data, dashboard: { alert_events: [event("X", { send_time: "2026-01-14T20:00:00+05:30" })] }, dispatch: null };
  const lanes = buildTimeline(early).lanes;
  assert.equal(lanes.find(l => l.id === "alerts"), undefined);
  assert.equal(lanes.find(l => l.id === "dispatch"), undefined);
  assert.deepEqual(buildTimeline({}).lanes, []);
});

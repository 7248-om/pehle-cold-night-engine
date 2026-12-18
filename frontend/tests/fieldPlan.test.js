import test from "node:test";
import assert from "node:assert/strict";
import { fieldAnswer, nightSpan, planSummary, schedule, usedHours } from "../src/fieldPlan.js";
test("pump runs crossing midnight", () => {
  assert.equal(schedule({start:"2026-01-14T23:00:00+05:30", stop:"2026-01-15T03:00:00+05:30", hours:4}), "23:00–03:00 IST · 4 h");
});

const run = { start: "2026-01-15T02:00:00+05:30", stop: "2026-01-15T07:00:00+05:30", hours: 5 };
const windows = [{ from: "2026-01-15T03:00:00+05:30", to: "2026-01-15T05:00:00+05:30" }];
const fields = [{ field_id: "A", run, windows }, { field_id: "B", run, windows }, { field_id: "C", run: null, windows: [] }];
const plan = {
  chosen: [{ field_id: "A", action: "cover", crew_h: 4, pump_h: 0 }],
  skipped: [{ field_id: "B", reason: "no_resources" }, { field_id: "C", reason: "no_window" }],
};

test("each field shows the action the plan chose, and no pump time when covering", () => {
  assert.deepEqual(fields.map(f => fieldAnswer(f, plan).kind), ["cover", "short", "none"]);
  assert.equal(fieldAnswer(fields[0], plan).run, null);
  const pumped = { ...plan, chosen: [{ field_id: "A", action: "irrigate", crew_h: 2, pump_h: 5 }] };
  assert.equal(fieldAnswer(fields[0], pumped).run, run);
  assert.deepEqual(planSummary(fields, plan), { atRisk: 2, protectedCount: 1 });
  assert.equal(usedHours(plan, "crew"), 4);
});

test("the night bar runs from 9 PM to 7 AM across midnight", () => {
  assert.deepEqual(nightSpan(run.start, run.stop), { left: 50, width: 50 });
  assert.deepEqual(nightSpan(windows[0].from, windows[0].to, 1), { left: 60, width: 30 });
  assert.deepEqual(nightSpan("2026-01-14T21:00:00+05:30", "2026-01-15T07:00:00+05:30", 1), { left: 0, width: 100 });
});

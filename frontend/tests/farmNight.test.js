import test from "node:test";
import assert from "node:assert/strict";
import { alertFor, dayBefore, limitsAfterOutage, limitsFrom, morningNight, suggested, toHours, tonightNight } from "../src/live/farmNight.js";
import { claimRows, clearDraft, readDraft, writeDraft } from "../src/claimRecord.js";
import { compareImpact, waitingFieldLine } from "../src/impactSummary.js";
import { mapPlots, taskList } from "../src/farmCompare.js";

const N = "2026-12-18", at = (day, clock) => `2026-12-${day}T${clock}:00+05:30`;
const fields = [
  { field_id: "A", name: "Canal side", crop: "potato", threshold_c: 0, at_risk: true, models_met: 2, model_count: 2, frost_windows: [{ from: at(19, "01:00"), to: at(19, "04:00") }] },
  { field_id: "B", name: "Hill plot", crop: "wheat", threshold_c: -1, at_risk: false, models_met: 0, model_count: 2, frost_windows: [] }];
const farm = { farm_id: "farm-1", name: "Ravi's farm", revision: 2, resources: { crew_hours: 6, pump_hours: 3 }, fields };
const data = { status: "ok", night: N, simulated: false, stale: false, forecast_fetched_at: "2026-12-18T12:00:00Z", fields,
  tasks: [{ field_id: "A", name: "Canal side", action: "irrigate", start: at(19, "00:00"), stop: at(19, "03:00"), crew_h: 1, pump_h: 3 }],
  alert: { status: "active", created_at: "2026-12-18T12:01:00Z", opened_at: null, first_frost: at(19, "01:00"), fields: ["Canal side"] } };
const record = { key: "farm-1#2026-12-18#live", revision: 3, night: N, strategy: "recommended", simulated: false, farm_revision: 2,
  forecast: data.forecast_fetched_at, benefit_inr: 900, greedy_inr: 800, outage: null, saved_at: "2026-12-18T13:00:00Z",
  limits: { people: 3, hours_each: 2, crew_hours: 6, pump_hours: 6, pump: [{ start: 4, end: 10 }] },
  pump: [{ from: at(19, "01:00"), to: at(19, "07:00") }], skipped: [{ field_id: "B", reason: "no_window" }],
  fields: fields.map(({ field_id, name, crop, threshold_c, models_met, model_count }) => ({ field_id, name, crop, threshold_c, models_met, model_count })),
  tasks: [{ field_id: "A", name: "Canal side", action: "cover", by: at(18, "23:00"), crew_h: 4, pump_h: 0, cost_inr: 1500, benefit_inr: 900 }] };

test("a real alert never calls itself practice, and a practice one always does", () => {
  const real = alertFor(data, at(18, "19:00")), practice = alertFor({ ...data, simulated: true }, at(18, "19:00"));
  assert.doesNotMatch(real.text_en + real.text_hi, /practice|अभ्यास/i);
  assert.match(practice.text_en, /^This is a practice alert\./);
  assert.match(practice.text_hi, /^यह एक अभ्यास है।/);
  assert.match(real.text_en, /potato tonight, from about 1:00 AM\. See what to do before 11:00 PM\./);
  assert.deepEqual(real.fields_at_risk.map(f => f.field_id), ["A"]);
});

test("the deadline follows the demo's rule, then the first frost hour, then none", () => {
  const late = alertFor(data, at(18, "23:30")), over = alertFor(data, at(19, "05:30"));
  assert.equal(Date.parse(alertFor(data, at(18, "19:00")).action_by), Date.parse(at(18, "23:00")));
  assert.deepEqual([Date.parse(late.action_by), late.at_frost], [Date.parse(at(19, "01:00")), true]);
  assert.deepEqual([over.action_by, over.risk_passed], [null, true]);
  assert.equal(alertFor({ ...data, alert: { ...data.alert, status: "cleared" } }, at(18, "19:00")), null);
});

test("step 1 starts from the farm's own hours and tonight's pump time", () => {
  const start = suggested(data, farm.resources);
  assert.deepEqual([start.people, start.hours_each], [3, 2]);
  assert.deepEqual(toHours(N, start.pump), [{ start: 3, end: 6 }]);
  assert.deepEqual(suggested(data, { crew_hours: 5, pump_hours: 0 }), { people: 5, hours_each: 1, cloth_fields: null, diesel_l: null, pump: [] });
});

test("a saved plan becomes the demo's night, and a newer forecast or farm makes it outdated", () => {
  const night = tonightNight({ farm, data, record, now: at(18, "19:00") });
  assert.deepEqual([night.tasks[0].by, night.tasks[0].crop, night.outdated, night.resources.people], [at(18, "23:00"), "potato", false, 3]);
  assert.equal(compareImpact(night).original.actionCostInr, 1500);
  const sameMoment = { ...record, forecast: at(18, "17:30") };
  assert.equal(tonightNight({ farm, data, record: sameMoment, now: at(18, "19:00") }).outdated, false);
  const newer = tonightNight({ farm: { ...farm, revision: 3 }, data, record, now: at(18, "19:00") });
  assert.deepEqual([newer.outdated, newer.farm_changed], [true, true]);
  assert.equal(tonightNight({ farm, data, record: null, now: at(18, "19:00") }).tasks, undefined);
});

test("limits keep the reason for a stopped pump until the farmer gives new times", () => {
  const off = { from: at(19, "03:00"), to: at(19, "05:00") };
  const after = limitsAfterOutage(N, record, off);
  assert.deepEqual([after.outage, after.pump], [{ start: 6, end: 8 }, [{ start: 4, end: 10 }]]);
  const split = [{ from: at(19, "01:00"), to: at(19, "03:00") }, { from: at(19, "05:00"), to: at(19, "07:00") }];
  const had = { ...record, pump: split, limits: after };
  assert.deepEqual(limitsFrom(N, { people: 2, hours_each: 2, pump: split, cloth_fields: null }, had).outage, { start: 6, end: 8 });
  assert.deepEqual(limitsFrom(N, { people: 2, hours_each: 2, pump: [], cloth_fields: 0 }, had), { people: 2, hours_each: 2, pump: [], cloth_fields: 0 });
});

test("the morning after uses what that night recorded", () => {
  assert.equal(dayBefore("2026-03-01"), "2026-02-28");
  const seen = { ...record, observations: { A: "changes", B: "clear" }, observed_at: "2026-12-19T02:00:00Z", alert: data.alert };
  const night = morningNight({ farm, record: seen, now: at(19, "07:30") });
  assert.deepEqual([night.closed, night.late], [true, false]);
  const [row] = claimRows(night);
  assert.deepEqual([row.id, row.alerted, row.task.action, row.models], ["A", true, "cover", 2]);
  const unplanned = morningNight({ farm, record: { ...seen, strategy: null, tasks: [], limits: {} }, now: at(19, "13:00") });
  assert.deepEqual([unplanned.tasks, unplanned.late, unplanned.plan_history], [null, true, []]);
});

test("lists use the farmer's names, and fields on the same ground do not overlap on the sketch", () => {
  const names = { A: "Canal side", B: "Hill plot" };
  assert.equal(taskList([{ field_id: "A", action: "cover" }], "en", names), "Canal side cover");
  assert.equal(waitingFieldLine([], { chosen: [{ field_id: "A", action: "cover" }], skipped: [] }, "hi", names), "तय काम: Canal side (ढकें)।");
  const [a, b] = mapPlots(["A", "B"].map(field_id => ({ field_id, position: "low", windows: [] })), {});
  assert.ok(a.x + a.width <= b.x && a.y === b.y);
});

test("two live farms keep their own damage photos until sign-out", () => {
  writeDraft("live/one", { notes: { A: "black leaves" } });
  readDraft("live/two");
  assert.equal(readDraft("live/one").notes.A, "black leaves");
  clearDraft();
  assert.deepEqual(readDraft("live/one").notes, {});
});

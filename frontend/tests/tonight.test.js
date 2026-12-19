import test from "node:test";
import assert from "node:assert/strict";
import { changeAdvice, clockChoices, duration, instant, jobState, skipReason } from "../src/tonight.js";

const N = "2026-01-14";
test("clock times land on the right side of midnight and keep a saved odd time", () => {
  assert.equal(instant(N, "22:00"), "2026-01-14T22:00:00+05:30");
  assert.equal(instant(N, "01:00"), "2026-01-15T01:00:00+05:30");
  assert.deepEqual(clockChoices(N, "01:30").slice(3, 7), ["00:00", "01:00", "01:30", "02:00"]);
  assert.equal(clockChoices(N, "07:00").length, 11);
});
test("time left reads naturally in both languages", () => {
  assert.equal(duration(285), "4 h 45 min");
  assert.equal(duration(60, "hi"), "1 घंटा");
  assert.equal(duration(0), "0 min");
});
test("a cover job has a finish time; a pump job starts, runs and ends", () => {
  const cover = { by: instant(N, "02:00"), stop: null }, pump = { by: instant(N, "01:00"), stop: instant(N, "07:00") };
  assert.deepEqual(jobState(cover, null, instant(N, "21:15")), { state: "todo", left: 285 });
  assert.equal(jobState(cover, null, instant(N, "03:00")).state, "late");
  assert.equal(jobState(pump, null, instant(N, "00:00")).state, "todo");
  assert.equal(jobState(pump, null, instant(N, "03:00")).state, "running");
  assert.equal(jobState(pump, null, instant(N, "08:00")).state, "ended");
  assert.equal(jobState(pump, "x", instant(N, "03:00")).state, "done");
});
test("a new plan never advises stopping work that has already started", () => {
  const pump = { id: "A", before: { action: "irrigate", by: instant(N, "01:00"), stop: instant(N, "07:00") }, after: null, same: false };
  const extra = { id: "B", before: null, after: { action: "cover", by: instant(N, "05:00") }, same: false };
  assert.deepEqual(changeAdvice([pump], instant(N, "03:00")), { rows: [], dropsStarted: true });
  assert.deepEqual(changeAdvice([pump, extra], instant(N, "03:00")), { rows: [extra], dropsStarted: true });
  assert.deepEqual(changeAdvice([pump], instant(N, "00:00")), { rows: [pump], dropsStarted: false });
});
test("a skipped field says what is missing without solver words", () => {
  const short = { reason: "no_resources", binding_constraint: "crew_only", smallest_change: { extra_crew_h: 1, extra_pump_h: 0 } };
  assert.equal(skipReason(short), "Not in the plan. It needs 1 more hour of work.");
  assert.equal(skipReason({ ...short, smallest_change: { extra_crew_h: 2, extra_pump_h: 3 } }), "Not in the plan. It needs 2 more hours of work and 3 more pump hours.");
  assert.match(skipReason({ reason: "no_resources", smallest_change: null }), /Not enough helpers/);
  assert.match(skipReason({ reason: "no_window" }), /No frost expected/);
  assert.match(skipReason(short, "hi"), /1 घंटा और काम/);
});

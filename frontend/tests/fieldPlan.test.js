import test from "node:test";
import assert from "node:assert/strict";
import { schedule, fraction } from "../src/fieldPlan.js";
test("zero capacity and runs crossing midnight", () => {
  assert.equal(fraction(0, 0), 0);
  assert.equal(schedule({start:"2026-01-14T23:00:00+05:30", stop:"2026-01-15T03:00:00+05:30", hours:4}), "23:00–03:00 IST · 4 h");
});

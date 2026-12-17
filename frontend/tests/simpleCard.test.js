import test from "node:test";
import assert from "node:assert/strict";
import { clockHands, deadlineWords, istClock } from "../src/simpleCard.js";

test("deadline words follow the spoken Hindi message", () => {
  assert.equal(deadlineWords("2026-01-15T01:00:00+05:30"), "रात 1 बजे");
  assert.equal(deadlineWords("2026-01-15T03:00:00+05:30"), "सुबह 3 बजे");
  assert.equal(deadlineWords("2026-01-14T23:30:00+05:30"), "रात 11:30 बजे");
  assert.equal(deadlineWords("2026-01-14T18:05:00+05:30"), "शाम 6:05 बजे");
  assert.equal(deadlineWords("2026-01-15T00:00:00+05:30"), "रात 12 बजे");
});

test("UTC input is read in IST", () => {
  assert.deepEqual(istClock("2026-01-14T21:30:00Z"), { hour: 3, minute: 0 });
  assert.equal(deadlineWords("2026-01-14T21:30:00Z"), "सुबह 3 बजे");
});

test("clock hands point at the deadline", () => {
  assert.deepEqual(clockHands("2026-01-15T03:00:00+05:30"), { hour: 90, minute: 0 });
  assert.deepEqual(clockHands("2026-01-14T21:30:00+05:30"), { hour: 285, minute: 180 });
  assert.equal(clockHands("not a time"), null);
  assert.equal(deadlineWords(undefined), null);
});

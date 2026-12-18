import test from "node:test";
import assert from "node:assert/strict";
import { whatIfStarts, captureScores } from "../src/whatIf.js";

const d = (farmer, shelter, volunteer) => [
  { audience: "farmer", p_event: farmer, threshold: 0.2 },
  { audience: "shelter", p_event: shelter, threshold: 0.35 },
  { audience: "volunteer", p_event: volunteer, threshold: 0.5 },
];
const captures = [
  { at: "2026-01-15T03:00:00+05:30", decisions: d(0.75, 0.75, 0.75) },
  { at: "2026-01-14T21:00:00+05:30", decisions: d(1 / 3, 1 / 3, 1 / 3) },
  { at: "2026-01-15T00:00:00+05:30", decisions: d(0.5, 0.5, 0.5) },
];

test("captures are sorted by time", () => {
  assert.deepEqual(captureScores(captures).map(c => c.at.slice(11, 16)), ["21:00", "00:00", "03:00"]);
});

test("the replay's own cutoffs reproduce 21:00, 00:00 and 03:00", () => {
  const rows = whatIfStarts(captures, [0.2, 0.35, 0.5]);
  assert.equal(rows[0].starts.farmer.slice(11, 16), "21:00");
  assert.equal(rows[1].starts.shelter.slice(11, 16), "00:00");
  assert.equal(rows[2].starts.volunteer.slice(11, 16), "03:00");
  assert.deepEqual(rows.map(r => r.current), [["farmer"], ["shelter"], ["volunteer"]]);
});

test("a score equal to the cutoff does not trigger, matching the engine's strict rule", () => {
  const [row] = whatIfStarts(captures, [0.5]);
  assert.equal(row.starts.farmer.slice(11, 16), "03:00");
});

test("a cutoff above every score never starts", () => {
  const [row] = whatIfStarts(captures, [0.9]);
  assert.deepEqual(row.starts, { farmer: null, shelter: null, volunteer: null });
});

test("missing captures are ignored", () => {
  assert.deepEqual(whatIfStarts([null, { at: "x", decisions: [] }], [0.2])[0].starts,
    { farmer: null, shelter: null, volunteer: null });
});

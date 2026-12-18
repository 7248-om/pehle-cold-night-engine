import test from "node:test";
import assert from "node:assert/strict";
import { revisionDiff } from "../src/revisionDiff.js";

const tick2200 = {
  as_of: "2026-01-14T22:00:00+05:30",
  hourly: { model_a: [], model_b: [], model_c: [] },
  decisions: [
    { audience: "farmer", p_event: 1 / 3, threshold: 0.35, should_alert: false },
  ],
};

const tick0000 = {
  as_of: "2026-01-15T00:00:00+05:30",
  hourly: { model_a: [], model_b: [], model_c: [], model_d: [] },
  decisions: [
    { audience: "farmer", p_event: 0.5, threshold: 0.35, should_alert: true },
  ],
};

const tick0300 = {
  as_of: "2026-01-15T03:00:00+05:30",
  hourly: { model_a: [], model_b: [], model_c: [], model_d: [] },
  decisions: [
    { audience: "farmer", p_event: 0.75, threshold: 0.35, should_alert: true },
  ],
};

test("detects Model D arrival and the crossing at 00:00", () => {
  const diff = revisionDiff(tick2200, tick0000);
  assert.deepEqual(diff.addedModels, ["Model D"]);
  assert.deepEqual(
    diff.rows.map(r => [r.audience, r.flipped, r.afterAlert]),
    [
      ["farmer", true, true],
    ]
  );
  assert.equal(diff.rows[0].before, 1 / 3);
  assert.equal(diff.rows[0].after, 0.5);
});

test("detects forecast revision at 03:00 without new models", () => {
  const diff = revisionDiff(tick0000, tick0300);
  assert.deepEqual(diff.addedModels, []);
  assert.deepEqual(
    diff.rows.map(r => [r.audience, r.flipped, r.before, r.after]),
    [
      ["farmer", false, 0.5, 0.75],
    ]
  );
});

test("returns null when either decision payload is missing", () => {
  assert.equal(revisionDiff(null, tick0000), null);
  assert.equal(revisionDiff(tick2200, null), null);
});

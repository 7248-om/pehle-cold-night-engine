import test from "node:test";
import assert from "node:assert/strict";
import { MODEL_STYLES, modelLabel, spreadLabels } from "../src/chartLayout.js";

test("close labels are pushed at least one gap apart", () => {
  const ys = spreadLabels([100, 104], 14);
  assert.ok(Math.abs(ys[1] - ys[0]) >= 14);
  assert.equal(ys[0], 100);
});

test("labels keep their order and input positions when already apart", () => {
  assert.deepEqual(spreadLabels([50, 10, 200], 14), [50, 10, 200]);
  const ys = spreadLabels([60, 58, 59], 12);
  const sorted = [...ys].sort((a, b) => a - b);
  sorted.slice(1).forEach((y, i) => assert.ok(y - sorted[i] >= 12 - 1e-9));
});

test("labels near the bottom edge shift up to stay inside", () => {
  const ys = spreadLabels([195, 198], 14, 0, 200);
  assert.ok(Math.max(...ys) <= 200);
  assert.ok(Math.abs(ys[1] - ys[0]) >= 14);
});

test("models have distinct colours and dash patterns and readable names", () => {
  const styles = Object.values(MODEL_STYLES);
  assert.equal(new Set(styles.map(s => s.color)).size, styles.length);
  assert.equal(new Set(styles.map(s => s.dash)).size, styles.length);
  assert.equal(modelLabel("model_d"), "Model D");
  assert.equal(modelLabel("ecmwf"), "ecmwf");
});

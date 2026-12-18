import test from "node:test";
import assert from "node:assert/strict";
import { summarizeModels } from "../src/cropEvidence.js";

const row = (effective, meets, hours = 0) => ({
  temp_2m_c: effective + 1, cooling_c: 1, effective_c: effective,
  meets_rule: meets, exposure_hours: hours,
});

test("counts qualifying models and finds each model's coldest hour", () => {
  const { models, hits } = summarizeModels({
    model_a: [row(0.5, false), row(-0.4, true, 1)],
    model_b: [row(1.2, false), row(0.8, false)],
  }, 0.2);
  assert.equal(hits, 1);
  assert.deepEqual(models.map(m => [m.id, m.coldest.effective_c, m.qualifies, m.hours]),
    [["model_a", -0.4, true, 1], ["model_b", 0.8, false, 0]]);
});

test("leave-one-out matches the engine's hits / count score and strict cutoff", () => {
  const hourly = {
    model_a: [row(-1, true)], model_b: [row(2, false)],
    model_c: [row(3, false)], model_d: [row(4, false)],
  };
  // All models: 1/4 = 0.25 > 0.2. Dropping model_a gives 0/3; dropping another gives 1/3.
  const { exclusions } = summarizeModels(hourly, 0.2);
  assert.deepEqual(exclusions.map(e => [e.id, e.score, e.crosses]), [
    ["model_a", 0, false], ["model_b", 1 / 3, true],
    ["model_c", 1 / 3, true], ["model_d", 1 / 3, true],
  ]);
  // A score equal to the cutoff does not cross, as in p > C/L.
  assert.equal(summarizeModels(hourly, 1 / 3).exclusions[1].crosses, false);
});

test("skips leave-one-out when only the single-model fallback would remain", () => {
  const { exclusions } = summarizeModels({ model_a: [row(-1, true)], model_b: [row(1, false)] }, 0.2);
  assert.deepEqual(exclusions, []);
});

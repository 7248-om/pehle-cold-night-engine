import test from "node:test";
import assert from "node:assert/strict";
import { cropCompare } from "../src/cropCompare.js";

const catalogue = { crops: [
  { crop: "potato", stage: "green_foliage", damage_threshold_c: 0 },
  { crop: "mustard", stage: "pod_filling", damage_threshold_c: 1, is_demo_placeholder: true },
  { crop: "wheat", stage: "flowering", damage_threshold_c: -1.1 },
] };
const hourly = { model_a: [], model_b: [], model_c: [] };
const result = (farmerId, label, crop, stage, p, threshold) => ({
  profile: { farmerId, label },
  data: { crop, stage, hourly, decisions: [{ audience: "farmer", p_event: p, threshold, should_alert: p > threshold }] },
});

test("each crop shows its boundary, models met, cutoff and decision", () => {
  const rows = cropCompare([
    result("F07", "Sita (F07) · Potato · Market", "potato", "green_foliage", 1 / 3, 0.2),
    result("F08", "Mohan (F08) · Mustard", "mustard", "pod_filling", 2 / 3, 0.294),
    result("F09", "Geeta (F09) · Wheat · Market", "wheat", "flowering", 0, 0.4),
  ], catalogue);
  assert.deepEqual(rows.map(r => [r.name, r.boundaryC, `${r.modelsMet}/${r.modelCount}`, r.alert]),
    [["Sita", 0, "1/3", true], ["Mohan", 1, "2/3", true], ["Geeta", -1.1, "0/3", false]]);
  assert.equal(rows[1].placeholder, true);
  assert.equal(rows[0].stage, "green foliage");
});

test("failed fetches are skipped", () => {
  assert.deepEqual(cropCompare([null, { profile: {}, data: null }], catalogue), []);
});

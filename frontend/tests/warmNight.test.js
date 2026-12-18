import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forecastSummary } from "../src/warmNight.js";

const december = JSON.parse(readFileSync(new URL("../../backend/data/khandauli.forecast.json", import.meta.url)));
const crops = JSON.parse(readFileSync(new URL("../../backend/data/crops.json", import.meta.url))).crops;

test("the saved December forecast is far above every crop boundary", () => {
  const s = forecastSummary(december);
  assert.ok(s.modelCount >= 2);
  assert.equal(s.airMinC, 8.3, "matches the showcase walkthrough's 8.3°C air minimum");
  for (const crop of crops) assert.ok(s.airMinC > crop.damage_threshold_c + 5);
  assert.equal(s.source, "Open-Meteo");
});

test("an empty forecast gives no minimum", () => {
  assert.equal(forecastSummary({}).airMinC, null);
});

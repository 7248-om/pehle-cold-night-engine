import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFarmSuggestions,
  loadFarmObservations,
  SAMPLE_OBSERVATION,
  saveFarmObservation,
} from "../src/farmSuggestions.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

const FIELDS = [
  { field_id: "A", crop: "potato", position: "low" },
  { field_id: "B", crop: "mustard", position: "middle" },
  { field_id: "C", crop: "wheat", position: "high" },
];

test("with no prior observations, shows the baseline plan with unchanged thresholds", () => {
  const out = buildFarmSuggestions("farm-F07", FIELDS, [], "2026-01-14");
  assert.equal(out.has_history, false);
  assert.equal(out.thresholds_unchanged, true);
  assert.deepEqual(out.suggestions, []);
  assert.match(out.baseline_note_en, /baseline plan/i);
  assert.match(out.baseline_note_hi, /मूल योजना/);
});

test("surfaces dated observations from the same farm and ignores other farms", () => {
  const history = [
    { farm_id: "farm-F08", night: "2026-01-13", observations: { A: "changes" } },
    SAMPLE_OBSERVATION,
    { farm_id: "farm-F07", night: "2026-01-14", observations: { C: "changes" } },
  ];
  const out = buildFarmSuggestions("farm-F07", FIELDS, history, "2026-01-14");
  assert.equal(out.has_history, true);
  assert.equal(out.thresholds_unchanged, true);
  assert.deepEqual(out.suggestions.map(s => [s.field_id, s.observation, s.night]), [
    ["A", "changes", "2026-01-10"],
    ["B", "clear", "2026-01-10"],
  ]);
  assert.match(out.suggestions[0].text_en, /2026-01-10/);
  assert.match(out.suggestions[0].text_en, /unchanged/i);
  assert.match(out.suggestions[0].text_hi, /2026-01-10/);
});

test("saveFarmObservation and loadFarmObservations round-trip per farm", () => {
  const storage = memoryStorage();
  assert.equal(saveFarmObservation(storage, SAMPLE_OBSERVATION), true);
  assert.equal(loadFarmObservations(storage, "farm-F07").length, 1);
  assert.equal(loadFarmObservations(storage, "farm-F08").length, 0);
});

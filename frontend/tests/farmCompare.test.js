import test from "node:test";
import assert from "node:assert/strict";
import {
  adviceText,
  mapPlots,
  outageTimes,
  planChange,
  reportSections,
  resourceDiff,
  scenarioRows,
  skippedExplanationText,
  spend,
  taskList,
} from "../src/farmCompare.js";

test("tasks read as short labels in both languages", () => {
  const tasks = [{ field_id: "A", action: "cover" }, { field_id: "B", action: "irrigate" }];
  assert.equal(taskList(tasks), "A cover · B pump");
  assert.equal(taskList(tasks, "hi"), "A ढकें · B पंप");
  assert.equal(taskList([]), "Nothing");
});

test("scenario rows keep the solver figures and mark infeasible ones", () => {
  const row = { scenario: "overnight_irrigation", tasks: [{ field_id: "A", action: "irrigate" }], action_cost_inr: 1000,
    fuel_l: 40, fuel_inr: 3600, crew_h: 5, pump_h: 20, net_benefit_inr: 51500, feasible: false };
  const [out] = scenarioRows([row]);
  assert.equal(out.label, "Pump all night");
  assert.equal(out.benefit, "₹51,500");
  assert.equal(out.fuel, "40 L · ₹3,600");
  assert.equal(out.feasible, false);
  assert.equal(spend(row), 4600);
});

test("outage spans cross midnight on the replay night", () => {
  assert.deepEqual(outageTimes("22:00-00:00", "2026-01-14"),
    { from: "2026-01-14T22:00:00+05:30", to: "2026-01-15T00:00:00+05:30" });
  assert.deepEqual(outageTimes("01:00-03:00", "2026-01-14"),
    { from: "2026-01-15T01:00:00+05:30", to: "2026-01-15T03:00:00+05:30" });
});

test("resource advice says when one resource alone is not enough", () => {
  const advice = { found: true, extra_crew_h: 1, extra_pump_h: 3, adds: [{ field_id: "B", action: "irrigate" }],
    benefit_gain_inr: 21900, crew_only_works: false, pump_only_works: false };
  assert.match(adviceText(advice), /Add 1 crew h and 3 pump h to include B pump/);
  assert.match(adviceText(advice), /Neither resource alone/);
  assert.match(adviceText({ found: false, bound_h: 6 }), /up to 6 h/);
});

test("the synthetic map places fields by slope and shows the chosen task", () => {
  const fields = [{ field_id: "A", crop: "potato", position: "low", score_text: "3 of 3", windows: [{ from: "x" }] },
    { field_id: "C", crop: "wheat", position: "high", score_text: "0 of 3", windows: [] }];
  const plots = mapPlots(fields, { chosen: [{ field_id: "A", action: "cover" }], skipped: [{ field_id: "C", reason: "no_window" }] });
  assert.deepEqual(plots.map(p => [p.id, p.y, p.task, p.reason, p.atRisk]),
    [["A", 120, "cover", null, true], ["C", 20, null, "no_window", false]]);
});

test("plan change lists each field, capacity and benefit", () => {
  const saved = { benefit: 68400, tasks: [
    { field_id: "A", action: "cover", by: "a", stop: null, crew_minutes: 240, pump_minutes: 0 },
    { field_id: "B", action: "irrigate", by: "b", stop: "c", crew_minutes: 180, pump_minutes: 360 }] };
  const proposal = { benefit: 46500, tasks: [saved.tasks[0]] };
  const change = planChange(saved, proposal);
  assert.deepEqual(change.rows.map(r => [r.id, r.same, !!r.after]), [["A", true, true], ["B", false, false]]);
  assert.deepEqual(change.crew, [7, 4]);
  assert.deepEqual(change.pump, [6, 0]);
  assert.deepEqual(change.benefit, [68400, 46500]);
});

test("the report only lists what the night view holds", () => {
  const night = { farm_id: "farm-F07", night: "2026-01-14", now: "n", forecast: { fetched_at: "f" },
    tasks: [{ field_id: "A", action: "cover" }], completed: { A: "t" },
    plan_history: [{ plan_id: "P3", at: "x", tasks: [], benefit: 1 }], skipped: [], fields: [] };
  const report = reportSections(night);
  assert.equal(report.tasks[0].done, "t");
  assert.equal(report.revisions[0].id, "P3");
  assert.equal(report.observations, null);
  assert.equal(reportSections({ ...night, plan_history: undefined, tasks: undefined }).tasks.length, 0);
});

test("resourceDiff shows gained, lost and switched slots with reasons", () => {
  const baseline = {
    resources: { crew_hours: 6, pump_hours: 3 },
    strategies: [{ strategy: "recommended", net_benefit_inr: 46500, tasks: [{ field_id: "A", action: "cover" }] }],
    skipped: [
      { field_id: "B", binding_constraint: "crew_only", text_en: "Field B waits for crew.", text_hi: "खेत B काम घंटों के लिए रुका।" },
      { field_id: "C", binding_constraint: "no_window", text_en: "Field C has no frost window.", text_hi: "खेत C में पाला नहीं।" },
    ],
  };
  const preview = {
    resources: { crew_hours: 7, pump_hours: 6 },
    strategies: [{ strategy: "recommended", net_benefit_inr: 68400, tasks: [{ field_id: "A", action: "cover" }, { field_id: "B", action: "irrigate" }] }],
    skipped: [
      { field_id: "C", binding_constraint: "no_window", text_en: "Field C has no frost window.", text_hi: "खेत C में पाला नहीं।" },
    ],
  };
  const up = resourceDiff(baseline, preview, "en");
  assert.equal(up.changed, true);
  assert.equal(up.crewDelta, 1);
  assert.equal(up.pumpDelta, 3);
  assert.equal(up.benefitDelta, 21900);
  assert.deepEqual(up.rows.map(r => [r.field_id, r.change]), [["A", "same"], ["B", "gained"], ["C", "same"]]);
  assert.match(up.rows[1].why, /Gained pump slot/);

  const down = resourceDiff(preview, baseline, "hi");
  assert.equal(down.rows.find(r => r.field_id === "B").change, "lost");
  assert.match(down.rows.find(r => r.field_id === "B").why, /खेत B/);
  assert.equal(skippedExplanationText(baseline.skipped[0], "hi"), "खेत B काम घंटों के लिए रुका।");
});

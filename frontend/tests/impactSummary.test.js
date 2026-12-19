import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compareImpact, summarizePlan, waitingFieldLine } from "../src/impactSummary.js";

test("summarizePlan reconciles fields, pump hours, diesel and cash spending with demo placeholder rates", () => {
  const original = summarizePlan({
    plan_id: "P1",
    benefit: 68400,
    tasks: [
      { field_id: "A", action: "cover", by: "2026-01-15T01:00:00+05:30", stop: null },
      { field_id: "B", action: "irrigate", by: "2026-01-15T01:00:00+05:30", stop: "2026-01-15T07:00:00+05:30" },
    ],
  });
  assert.equal(original.fieldsScheduled, 2);
  assert.equal(original.pumpH, 6);
  assert.equal(original.actionCostInr, 2100);
  assert.equal(original.fuelL, 12);
  assert.equal(original.fuelInr, 1080);
  assert.equal(original.cashSpendInr, 3180);
  assert.equal(original.benefitBeforeDieselInr, 68400);
});

test("compareImpact compares original and revised revisions identically for dashboard and report", () => {
  const night = {
    plan_history: [
      {
        plan_id: "P1",
        benefit: 68400,
        tasks: [
          { field_id: "A", action: "cover", by: "2026-01-15T01:00:00+05:30", stop: null },
          { field_id: "B", action: "irrigate", by: "2026-01-15T01:00:00+05:30", stop: "2026-01-15T07:00:00+05:30" },
        ],
      },
      {
        plan_id: "P2",
        benefit: 46500,
        tasks: [
          { field_id: "A", action: "cover", by: "2026-01-15T01:00:00+05:30", stop: null },
        ],
      },
    ],
  };
  const impact = compareImpact(night);
  assert.equal(impact.simulated, true);
  assert.equal(impact.isComparison, true);
  assert.deepEqual(impact.deltas, {
    fieldsScheduled: -1,
    pumpH: -6,
    cashSpendInr: -1680,
    benefitBeforeDieselInr: -21900,
  });
  assert.deepEqual(impact.revisions[0], impact.original);
  assert.deepEqual(impact.revisions[1], impact.revised);
});

test("waitingFieldLine tells a first-time viewer which field runs and which waits in EN and HI", () => {
  const plan = {
    chosen: [{ field_id: "A", action: "cover" }],
    skipped: [
      { field_id: "B", reason: "no_resources", binding_constraint: "crew_only" },
      { field_id: "C", reason: "no_window" },
    ],
  };
  assert.equal(waitingFieldLine([], plan, "en"), "Scheduled: Field A (cover). Waiting: Field B (crew hours short).");
  assert.equal(waitingFieldLine([], plan, "hi"), "तय काम: खेत A (ढकें)। प्रतीक्षा में: खेत B (काम के घंटे कम)।");
});

test("Phase 3 walkthrough, polish, report and docs preserve honesty and structure", () => {
  const rail = readFileSync(new URL("../src/shell/PresenterRail.jsx", import.meta.url), "utf8");
  assert.match(rail, /Restart/);
  assert.match(rail, /Skip/);

  const schedule = ["FarmSchedule", "TonightPlan", "MorningCheck"]
    .map(name => readFileSync(new URL(`../src/screens/${name}.jsx`, import.meta.url), "utf8")).join("\n");
  assert.match(schedule, /ImpactDashboard/);
  assert.match(schedule, /Deadline moved/);
  assert.match(schedule, /data-story-focus="outage"/);
  assert.match(schedule, /data-story-focus="morning"/);

  const dashboard = readFileSync(new URL("../src/screens/ImpactDashboard.jsx", import.meta.url), "utf8");
  assert.match(dashboard, /makes no claim about actual crop losses prevented/i);

  const baseCss = readFileSync(new URL("../src/styles/base.css", import.meta.url), "utf8");
  assert.match(baseCss, /prefers-reduced-motion: reduce/);
  assert.match(baseCss, /:focus-visible/);

  const appCss = readFileSync(new URL("../src/styles/app.css", import.meta.url), "utf8");
  assert.match(appCss, /@media \(max-width: 400px\)/);

  const arch = readFileSync(new URL("../../docs/architecture.md", import.meta.url), "utf8");
  assert.match(arch, /Hosted replay/i);
  assert.match(arch, /Local live mode/i);
  assert.match(arch, /Optional \/ not deployed/i);
  assert.match(arch, /Pehle-farm\.mp4/);

  const slides = readFileSync(new URL("../../docs/slides.md", import.meta.url), "utf8");
  assert.match(slides, /Hosted replay/i);
  assert.match(slides, /Local live mode/i);
  assert.match(slides, /Optional \/ not deployed/i);
});

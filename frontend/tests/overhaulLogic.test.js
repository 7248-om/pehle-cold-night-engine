import test from "node:test";
import assert from "node:assert/strict";
import { mix, nightProgress, skyFor } from "../src/sky.js";
import { journeySteps, overviewKpis } from "../src/journey.js";
import { cutoffLadder, capturesBefore } from "../src/cutoffLadder.js";
import { raceOutcome } from "../src/raceView.js";

test("the sky runs from night at 21:00 to dawn at 05:00", () => {
  assert.equal(nightProgress("2026-01-14T21:00:00+05:30"), 0);
  assert.equal(nightProgress("2026-01-15T01:00:00+05:30"), 0.5);
  assert.equal(nightProgress("2026-01-15T05:00:00+05:30"), 1);
  assert.equal(nightProgress("2026-01-14T20:59:00+05:30"), 0);
  assert.equal(skyFor("2026-01-15T05:00:00+05:30").phase, "Dawn");
  assert.equal(skyFor("2026-01-15T03:00:00+05:30").phase, "Before dawn");
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.match(skyFor("2026-01-14T21:15:00+05:30").top, /^#[0-9a-f]{6}$/);
});

const dec = (audience, state, crossing) => ({ audience, timing_state: state, first_crossing: crossing, p_event: 0.4, threshold: 0.2 });
const forecast = (states) => ({
  forecast_at: "2026-01-14T21:00:00+05:30", zone_p_event: 0.4,
  decisions: [dec("farmer", ...states[0]), dec("shelter", ...states[1]), dec("volunteer", ...states[2])],
});

test("journey at 21:15: alerts out, confirmations open, shelter and volunteers waiting", () => {
  const f = forecast([["OPEN", "2026-01-14T21:00:00+05:30"], ["WAITING", null], ["WAITING", null]]);
  const steps = journeySteps({ forecast: f, dashboard: { sent_total: 8, confirmed: 1, follow_up: [] }, dispatch: null });
  assert.deepEqual(steps.map(s => s.state), ["done", "done", "active", "waiting", "waiting", "waiting"]);
  assert.equal(steps[2].detail, "1 of 8 confirmed");
  assert.equal(steps[1].detail, "8 sent from 21:00 IST");
});

test("journey flags unanswered alerts and marks the report done at the end", () => {
  const f = forecast([["EXPIRED", "2026-01-14T21:00:00+05:30"], ["OPEN", "2026-01-15T00:00:00+05:30"], ["WAITING", null]]);
  const dashboard = { sent_total: 8, confirmed: 1, follow_up: Array.from({ length: 7 }, () => ({ status: "FLAGGED" })) };
  const steps = journeySteps({ forecast: f, dashboard, dispatch: null, atEnd: true });
  assert.equal(steps[2].state, "attention");
  assert.equal(steps[2].detail, "1 of 8 confirmed · 7 flagged");
  assert.equal(steps[3].state, "active");
  assert.equal(steps[5].state, "done");
});

test("journey before the first forecast is all waiting", () => {
  assert.ok(journeySteps({ forecast: null, dashboard: null, dispatch: null }).every(s => s.state === "waiting"));
  assert.deepEqual(overviewKpis({}), { sent: null, confirmed: null, flagged: null, blankets: null, bundles: null });
});

test("cutoff ladder shows each audience crossing at a different capture", () => {
  const cap = (at, scores) => ({ at, decisions: ["farmer", "shelter", "volunteer"].map((a, i) =>
    ({ audience: a, p_event: scores[i], threshold: [0.2, 0.35, 0.5][i] })) });
  const ladder = cutoffLadder([
    cap("2026-01-15T03:00:00+05:30", [0.9, 0.6, 0.55]),
    cap("2026-01-14T21:00:00+05:30", [0.33, 0.33, 0.33]),
    cap("2026-01-15T00:00:00+05:30", [0.5, 0.5, 0.5]),
  ]);
  assert.deepEqual(ladder.map(l => [l.audience, l.cutoff, l.firstAbove?.slice(11, 16)]),
    [["farmer", 0.2, "21:00"], ["shelter", 0.35, "00:00"], ["volunteer", 0.5, "03:00"]]);
  assert.equal(ladder[2].marks.length, 3);
  assert.equal(ladder[2].latest.score, 0.55);
  assert.deepEqual(cutoffLadder([]), []);
  assert.deepEqual(capturesBefore("2026-01-15T00:00:00+05:30").map(c => c.slice(11, 16)), ["21:00"]);
});

test("race outcome names the winner and offers the loser another bundle", () => {
  const out = raceOutcome("B1", ["V1", "V2"], [
    { status: "fulfilled", value: { volunteer_id: "V1", claimed_at: "2026-01-15T03:00:00+05:30" } },
    { status: "rejected", reason: { code: "ALREADY_CLAIMED", alternativeBundleId: "B2" } },
  ]);
  assert.equal(out.winner.volunteerId, "V1");
  assert.deepEqual(out.losers, [{ volunteerId: "V2", alternative: "B2" }]);
  assert.equal(out.failure, null);
  const err = raceOutcome("B1", ["V1"], [{ status: "rejected", reason: { code: "WINDOW_CLOSED" } }]);
  assert.equal(err.winner, null);
  assert.equal(err.failure.code, "WINDOW_CLOSED");
});

test("old view links still open the renamed screens", async () => {
  const { linkedView, TABS } = await import("../src/replayConfig.js");
  assert.deepEqual(linkedView("?tab=cost-loss"), { tickIndex: null, tab: "forecast" });
  assert.deepEqual(linkedView("?at=00:00&tab=dashboard"), { tickIndex: 4, tab: "community" });
  assert.deepEqual(linkedView("?tab=report"), { tickIndex: null, tab: "report" });
  assert.equal(linkedView("?tab=fields").tab, "fields");
  assert.deepEqual(TABS.map(t => t.id), ["overview", "forecast", "fields", "farmer", "community", "dispatch", "report"]);
});

test("every story beat names a panel to highlight and one thing to do", async () => {
  const { STORY } = await import("../src/story.js");
  assert.equal(STORY.length, 8);
  for (const beat of STORY) assert.ok(beat.focus && beat.cue, beat.id);
});

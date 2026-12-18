import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dawnReport } from "../src/dawnReport.js";

const demo = JSON.parse(readFileSync(new URL("../../backend/data/community.demo.json", import.meta.url)));
const crossing = (audience, at) => ({ audience, timing_state: "EXPIRED", first_crossing: at });
const forecast = {
  zone_p_event: 0.5,
  single_rule: { first_trigger: "2026-01-14T21:00:00+05:30", boundary_c: 1.5 },
  decisions: [
    crossing("farmer", "2026-01-14T21:00:00+05:30"),
    crossing("shelter", "2026-01-15T00:00:00+05:30"),
    crossing("volunteer", "2026-01-15T03:00:00+05:30"),
  ],
};
const dashboard = {
  total: 8, confirmed: 1, community_size: 10, forecast_driven: true,
  follow_up: [
    { farmer_id: "F01", name: "Ramesh", status: "FLAGGED" },
    { farmer_id: "F02", name: "Geeta", status: "FLAGGED" },
    { farmer_id: "F04", name: "Ravi", status: "REMINDED" },
  ],
};
const claimed = { ...demo, bundles: demo.bundles.map(b => b.bundle_id === "B1" ? { ...b, status: "claimed" } : b) };

test("summarises timing, alerts, blankets and bundles for the night", () => {
  const report = dawnReport({ forecast, dashboard, dispatch: claimed });
  assert.deepEqual(report.actions.map(a => [a.audience, a.firstCrossing.slice(11, 16)]),
    [["farmer", "21:00"], ["shelter", "00:00"], ["volunteer", "03:00"]]);
  assert.equal(report.singleRule, "2026-01-14T21:00:00+05:30");
  assert.deepEqual(report.alerts, { sent: 8, confirmed: 1, flagged: ["Ramesh", "Geeta"], awaiting: 3, screened: 10, replyMinutes: [] });
  assert.deepEqual(report.blankets, { needed: 27, covered: 15, unmet: 12 });
  assert.deepEqual(report.bundles, { claimed: 1, total: 3, reassigned: 0 });
});

test("an action that never crossed stays null instead of a guessed time", () => {
  const quiet = { ...forecast, single_rule: { first_trigger: null }, decisions: [{ audience: "volunteer", first_crossing: null }] };
  const report = dawnReport({ forecast: quiet, dashboard, dispatch: demo });
  assert.deepEqual(report.actions, [{ audience: "volunteer", label: "Volunteer blankets", firstCrossing: null }]);
  assert.equal(report.singleRule, null);
  assert.equal(report.blankets, null);
});

test("reply times come from alert events and skip unconfirmed alerts", async () => {
  const { replyMinutes } = await import("../src/dawnReport.js");
  const sent = "2026-01-14T21:00:00+05:30";
  assert.deepEqual(replyMinutes([
    { send_time: sent, confirmed_at: "2026-01-14T21:16:00+05:30" },
    { send_time: sent, confirmed_at: "2026-01-14T15:32:00.000000Z" },
    { send_time: sent, confirmed_at: null },
  ]), [2, 16]);
  assert.deepEqual(replyMinutes(undefined), []);
});

test("returns null until every input has loaded", () => {
  assert.equal(dawnReport({ forecast, dashboard, dispatch: null }), null);
  assert.equal(dawnReport({ forecast: null, dashboard, dispatch: demo }), null);
});

test("nightLog exports simulated flag, alert events, and dispatch events", async () => {
  const { nightLog } = await import("../src/dawnReport.js");
  const richForecast = { ...forecast, run_id: "R9", as_of: "2026-01-15T05:00:00+05:30" };
  const richDash = {
    ...dashboard,
    alert_events: [{ alert_id: "A07", farmer_id: "F07", status: "CONFIRMED" }],
    not_alerted: [{ farmer_id: "F03", crop: "wheat" }],
  };
  const richDispatch = {
    ...claimed,
    events: [{ event_id: "E1", event: "claimed", entity_id: "B1" }],
  };
  const log = nightLog({ forecast: richForecast, dashboard: richDash, dispatch: richDispatch });
  assert.equal(log.simulated, true);
  assert.match(log.notice, /simulated/i);
  assert.equal(log.run_id, "R9");
  assert.equal(log.alert_events.length, 1);
  assert.equal(log.not_alerted.length, 1);
  assert.equal(log.dispatch_events.length, 1);
  assert.deepEqual(log.summary.blankets, { needed: 27, covered: 15, unmet: 12 });
  assert.equal(nightLog({ forecast: null, dashboard: richDash, dispatch: richDispatch }), null);
});

test("cleared alerts remain in the historical send count", () => {
  const report = dawnReport({ forecast, dispatch: demo, dashboard: { ...dashboard, total: 1, sent_total: 8, follow_up: [] } });
  assert.equal(report.alerts.sent, 8);
  assert.equal(report.alerts.awaiting, 0);
});

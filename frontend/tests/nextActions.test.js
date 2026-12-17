import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { nextActions } from "../src/nextActions.js";

const demo = JSON.parse(readFileSync(new URL("../../backend/data/community.demo.json", import.meta.url)));
const row = (name, zone, status) => ({ farmer_id: name, name, zone, status });
const dashboard = {
  follow_up: [
    row("Aman", "Canal road", "FLAGGED"),
    row("Meena", "Market", "FLAGGED"),
    row("Ravi", "North fields", "FLAGGED"),
    row("Dev", "Market", "FLAGGED"),
    row("Neha", "Market", "REMINDED"),
    row("Kiran", "Market", "PENDING"),
  ],
};
const forecast = (state = "OPEN") => ({
  zone_p_event: 0.5,
  decisions: [{ audience: "volunteer", timing_state: state, first_crossing: "2026-01-15T03:00:00+05:30" }],
});

test("visits come first, grouped by zone and ordered by vulnerability", () => {
  const actions = nextActions({ dashboard, dispatch: demo, forecast: forecast() });
  assert.deepEqual(actions.map(a => a.kind), ["visit", "visit", "visit", "watch", "blankets", "pickup"]);
  assert.equal(actions[0].title, "Check in with Meena, Dev in Market");
  assert.match(actions[0].reason, /vulnerability 85%/);
  assert.match(actions[1].title, /North fields/);
  assert.match(actions[2].title, /Canal road/);
  assert.equal(actions[3].title, "Watch 1 reminded farmer");
});

test("the blanket action cites coverage and the short zones", () => {
  const blankets = nextActions({ dashboard: { follow_up: [] }, dispatch: demo, forecast: forecast() })
    .find(a => a.kind === "blankets");
  assert.equal(blankets.title, "Find 12 more blankets");
  assert.equal(blankets.reason, "15 of 27 covered by planned bundles · short: Market 7, North fields 5");
});

test("pickup advice follows the dispatch phase", () => {
  const kinds = state => nextActions({ dashboard: { follow_up: [] }, dispatch: demo, forecast: forecast(state) }).map(a => a.kind);
  assert.ok(kinds("OPEN").includes("pickup"));
  assert.ok(!kinds("EXPIRED").includes("pickup"));
  const shelter = { ...forecast(), decisions: [{ audience: "shelter", timing_state: "OPEN", first_crossing: "2026-01-15T00:00:00+05:30" }] };
  assert.ok(nextActions({ dashboard: { follow_up: [] }, dispatch: demo, forecast: shelter }).some(a => a.kind === "prepare"));
});

test("nothing to do yields an empty list", () => {
  assert.deepEqual(nextActions({ dashboard: { follow_up: [] }, dispatch: null, forecast: null }), []);
  assert.deepEqual(nextActions({}), []);
});

test("adds neighbour check-in suggestion when a same-zone farmer is confirmed", () => {
  const withConfirmed = {
    ...dashboard,
    alert_events: [
      { farmer_id: "F07", name: "Sita", zone: "Market", status: "CONFIRMED" },
      { farmer_id: "F01", name: "Meena", zone: "Market", status: "FLAGGED" },
    ],
  };
  const actions = nextActions({ dashboard: withConfirmed, dispatch: demo, forecast: forecast() });
  assert.equal(
    actions[0].suggestion,
    "Suggestion: a confirmed farmer in Market (Sita) could check on Meena, Dev."
  );
  assert.equal(actions[1].suggestion, undefined);
});

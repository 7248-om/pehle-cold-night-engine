import test from "node:test";
import assert from "node:assert/strict";
import { nextActions } from "../src/nextActions.js";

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
test("visits come first, grouped by zone and in a stable order", () => {
  const actions = nextActions({ dashboard });
  assert.deepEqual(actions.map(a => a.kind), ["visit", "visit", "visit", "watch"]);
  assert.match(actions[0].title, /Canal road/);
  assert.equal(actions[1].title, "Check in with Meena, Dev in Market");
  assert.equal(actions[1].reason, "No reply after the reminder");
  assert.match(actions[2].title, /North fields/);
  assert.equal(actions[3].title, "Watch 1 reminded farmer");
});

test("nothing to do yields an empty list", () => {
  assert.deepEqual(nextActions({ dashboard: { follow_up: [] } }), []);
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
  const actions = nextActions({ dashboard: withConfirmed });
  assert.equal(
    actions[1].suggestion,
    "Suggestion: a confirmed farmer in Market (Sita) could check on Meena, Dev."
  );
  assert.equal(actions[0].suggestion, undefined);
});

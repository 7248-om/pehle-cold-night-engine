import test from "node:test";
import assert from "node:assert/strict";
import { alertLoad } from "../src/alertLoad.js";

test("counts alerts, reminders and the most messages any farmer received", () => {
  const load = alertLoad([
    { farmer_id: "F07", send_time: "21:00", reminded_at: null },
    { farmer_id: "F01", send_time: "21:00", reminded_at: "22:00" },
    { farmer_id: "F02", send_time: "21:00", reminded_at: "22:00" },
  ], [
    { night: "2026-01-04", outcome: "false_alarm" },
    { night: "2026-01-10", outcome: "correct_alert" },
  ]);
  assert.deepEqual(load, {
    farmers: 3, alerts: 3, reminders: 2, maxAlertsPerFarmer: 1, maxMessagesPerFarmer: 2,
    pastNights: 2, pastFalseAlarms: 1,
  });
});

test("an empty night has no load", () => {
  assert.equal(alertLoad().maxMessagesPerFarmer, 0);
});

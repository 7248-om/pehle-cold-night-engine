import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { blanketPlan } from "../src/blanketPlan.js";

const demo = JSON.parse(readFileSync(new URL("../../backend/data/community.demo.json", import.meta.url)));
const trigger = (audience, timing_state = "OPEN") => ({
  audience, timing_state, first_crossing: "2026-01-15T00:00:00+05:30",
});
const forecast = { zone_p_event: 0.5, decisions: [trigger("shelter")] };

test("farmer alerts do not open dispatch and expired crossings are review only", () => {
  const phase = d => blanketPlan(demo, { ...forecast, decisions: [d] }).phase;
  assert.equal(phase(trigger("farmer")), "Waiting");
  assert.equal(phase(trigger("shelter")), "Prepare stock");
  assert.equal(phase(trigger("volunteer")), "Pickup open");
  assert.equal(phase(trigger("volunteer", "EXPIRED")), "Window closed");
  assert.equal(phase(trigger("shelter", "CLEARED")), "Window closed");
});

test("both API shapes yield the same ranked routes and projected gaps", () => {
  const plan = blanketPlan(demo, forecast);
  assert.deepEqual(plan, blanketPlan({ ...demo, points: demo.collection_points, collection_points: undefined }, forecast));
  assert.deepEqual(plan.routes.map(r => r.id), ["B1", "B3", "B2"]);
  assert.deepEqual(plan.zones.map(z => z.unmet), [7, 5, 0]);
  assert.equal(plan.covered, 15);
  assert.equal(plan.unmet, 12);
});

test("empty stock or fewer than five blankets cannot fund a whole bundle", () => {
  for (const stock of [[], [{ ...demo.stock[0], quantity: 4 }]]) {
    const plan = blanketPlan({ ...demo, stock }, forecast);
    assert.equal(plan.unmet, 27);
    assert.deepEqual(plan.routes, []);
  }
});

test("a shared point funds the highest priority destination first", () => {
  const stock = [{ ...demo.stock[0], quantity: 5 }];
  const bundles = demo.bundles.map(b => ({ ...b, point_id: "P1" })).reverse();
  const plan = blanketPlan({ ...demo, stock, bundles }, forecast);
  assert.deepEqual(plan.routes.map(r => r.to), ["Market"]);
  assert.equal(plan.unmet, 22);
});

test("a claim reserves stock once and a shelter surplus needs no bundle", () => {
  const dispatch = structuredClone(demo);
  dispatch.bundles[0].status = "claimed";
  dispatch.stock[0].quantity -= 5;
  assert.equal(blanketPlan(dispatch, forecast).unmet, 12);
  dispatch.shelters[1].blankets_available = 20;
  const plan = blanketPlan(dispatch, forecast);
  assert.equal(plan.unmet, 7);
  assert.equal(plan.points.find(p => p.id === "P2").remaining, 5);
});

test("pickup preserves coverage and delivery moves blankets to shelter exactly once", () => {
  const data = structuredClone(demo);
  data.stock[0].quantity -= 5;
  data.bundles[0].status = "picked_up";
  const transit = blanketPlan(data, forecast);
  assert.equal(transit.needed, 27);
  assert.equal(transit.unmet, 12);
  data.bundles[0].status = "delivered";
  data.shelters[0].blankets_available += 5;
  const delivered = blanketPlan(data, forecast);
  assert.equal(delivered.needed, 22);
  assert.equal(delivered.unmet, 12);
  assert.equal(delivered.routes.some(route => route.id === "B1"), false);
});

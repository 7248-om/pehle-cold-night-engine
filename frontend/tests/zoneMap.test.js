import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { routeLabel, zoneMap } from "../src/zoneMap.js";

const demo = JSON.parse(readFileSync(new URL("../../backend/data/community.demo.json", import.meta.url)));
const dispatch = { zones: demo.zones, points: demo.collection_points, bundles: demo.bundles };

test("zones run west to east in a row, or north to south in a column", () => {
  const row = zoneMap(dispatch, null, { width: 600, height: 320 }).zones.map(z => z.name);
  assert.deepEqual(row, ["Canal road", "Market", "North fields"]);
  const column = zoneMap(dispatch, null, { width: 300, height: 460, vertical: true }).zones;
  assert.deepEqual(column.map(z => z.name), ["North fields", "Market", "Canal road"]);
  assert.ok(column[0].y < column[1].y && column[1].y < column[2].y);
});

test("routes to another zone curve outside the zones; same-zone routes do not", () => {
  const map = zoneMap(dispatch, null, { width: 600, height: 320 });
  const lowest = Math.max(...map.zones.map(z => z.y));
  for (const a of map.arrows) {
    if (a.sameZone) assert.equal(a.control, null);
    else assert.ok(a.control.y > lowest + 60);
  }
  const column = zoneMap(dispatch, null, { width: 300, height: 460, vertical: true });
  const b2 = column.arrows.find(a => !a.sameZone);
  assert.ok(b2.control.x > Math.max(...column.zones.map(z => z.x)) + 60);
});

test("bundles sharing a route are grouped, and same-zone routes are marked", () => {
  const map = zoneMap(dispatch, null);
  assert.deepEqual(map.arrows.map(a => [a.bundles.map(b => b.id).join("+"), a.sameZone, a.status]),
    [["B1+B3", true, "available"], ["B2", false, "available"]]);
  const b2 = map.arrows.find(a => a.bundles[0].id === "B2");
  const north = map.zones.find(z => z.name === "North fields");
  assert.deepEqual(b2.to, { x: north.x, y: north.y });
  assert.equal(routeLabel(map.arrows[0]), "B1 planned, B3 planned");
});

test("a route turns solid once any bundle on it is reserved", () => {
  const claimed = { ...dispatch, bundles: dispatch.bundles.map(b => b.bundle_id === "B1" ? { ...b, status: "claimed" } : b) };
  assert.equal(zoneMap(claimed, null).arrows[0].status, "moving");
});

test("risk and shortfall come from the blanket plan when given", () => {
  const plan = { zones: [{ id: "agra-khandauli-01", risk: "High", unmet: 7 }] };
  const market = zoneMap(dispatch, plan).zones.find(z => z.name === "Market");
  assert.equal(market.risk, "High");
  assert.equal(market.short, 7);
});

test("zones without coordinates still get distinct places", () => {
  const map = zoneMap({ zones: [{ zone_id: "a", name: "A" }, { zone_id: "b", name: "B" }] }, null);
  assert.notEqual(map.zones[0].x, map.zones[1].x);
  assert.deepEqual(zoneMap(null, null), { zones: [], points: [], arrows: [] });
});

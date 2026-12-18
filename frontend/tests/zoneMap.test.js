import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { zoneMap } from "../src/zoneMap.js";

const demo = JSON.parse(readFileSync(new URL("../../backend/data/community.demo.json", import.meta.url)));
const dispatch = { zones: demo.zones, points: demo.collection_points, bundles: demo.bundles };

test("north is up and every zone stays inside the drawing", () => {
  const map = zoneMap(dispatch, null, { width: 600, height: 320, pad: 70 });
  const by = Object.fromEntries(map.zones.map(z => [z.name, z]));
  assert.ok(by["North fields"].y < by["Market"].y && by["Market"].y < by["Canal road"].y);
  for (const z of map.zones) assert.ok(z.x >= 70 && z.x <= 530 && z.y >= 70 && z.y <= 250);
});

test("each bundle draws an arrow from its collection point to its destination zone", () => {
  const map = zoneMap(dispatch, null);
  assert.deepEqual(map.arrows.map(a => [a.id, a.status, a.sameZone]),
    [["B1", "available", true], ["B2", "available", false], ["B3", "available", true]]);
  const b2 = map.arrows.find(a => a.id === "B2");
  const north = map.zones.find(z => z.name === "North fields");
  assert.deepEqual(b2.to, { x: north.x, y: north.y });
});

test("risk and shortfall come from the blanket plan when given", () => {
  const plan = { zones: [{ id: "agra-khandauli-01", risk: "High", unmet: 7 }] };
  const market = zoneMap(dispatch, plan).zones.find(z => z.name === "Market");
  assert.equal(market.risk, "High");
  assert.equal(market.short, 7);
});

test("zones without coordinates are spread out instead of failing", () => {
  const map = zoneMap({ zones: [{ zone_id: "a", name: "A" }, { zone_id: "b", name: "B" }] }, null);
  assert.notEqual(map.zones[0].x, map.zones[1].x);
  assert.deepEqual(zoneMap(null, null), { zones: [], points: [], arrows: [] });
});

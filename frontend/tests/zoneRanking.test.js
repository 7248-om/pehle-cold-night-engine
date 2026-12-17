import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { rankZones } from "../src/zoneRanking.js";

const demo = JSON.parse(readFileSync(new URL("../../backend/data/community.demo.json", import.meta.url)));

test("shortfalls use local supplies and ignore stock, bundles and other zones' surplus", () => {
  const rows = rankZones(demo, 0.5);
  assert.deepEqual(rows.map(r => [r.name, r.bedGap, r.blanketGap, r.score, r.risk]), [
    ["Market", 14, 17, 69, "High"], ["North fields", 6, 10, 57, "Moderate"],
    ["Canal road", 0, 0, 27, "Low"],
  ]);
  assert.deepEqual(rankZones({ ...demo, stock: [], bundles: [] }, 0.5), rows);
});

test("exposure changes priority points without changing demand", () => {
  const low = rankZones(demo, 0), high = rankZones(demo, 1);
  assert.equal(high[0].score - low[0].score, 30);
  assert.equal(high[0].bedGap, low[0].bedGap);
  assert.deepEqual(rankZones(demo, undefined), []);
});

test("sum shelter capacity and handle zero demand and absent shelters", () => {
  const zone = demo.zones[0];
  const s = demo.shelters[0];
  const rows = rankZones({ zones: [zone], shelters: [s, s] }, 0);
  assert.deepEqual([rows[0].bedGap, rows[0].blanketGap], [6, 12]);
  assert.equal(rankZones({ zones: [zone], shelters: [] }, 0)[0].bedGap, 22);
  const empty = { ...zone, people_needing_shelter: 0, vulnerability_score: 0 };
  assert.equal(rankZones({ zones: [empty], shelters: [] }, 0)[0].score, 0);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { blankField, fieldPayload, fitWithin, navFor, rupees } from "../src/live/liveApi.js";

test("navigation follows the role", () => {
  assert.deepEqual(navFor("farmer").map(n => n[0]), ["tonight", "messages", "farm", "data"]);
  assert.deepEqual(navFor("farmer", true).map(n => n[0]), ["tonight", "plan", "messages", "farm", "data"]);
  assert.ok(!navFor("admin", true).some(n => n[0] === "plan"));
  assert.ok(!navFor("coordinator").some(n => n[0] === "audit"));
  assert.equal(navFor("admin").at(-2)[0], "audit");
  assert.ok(["admin", "coordinator", "farmer"].every(r => navFor(r).at(-1)[0] === "data"));
  assert.ok(navFor("admin").some(n => n[0] === "settings"));
  assert.ok(!navFor("coordinator").some(n => n[0] === "settings"));
  assert.ok(navFor("coordinator").some(n => n[0] === "crops"));
});

test("field payload keeps only editable keys and numbers", () => {
  const rows = [{ ...blankField(0), field_id: "A", area_acres: "1.5", value_inr: "45000.4", action_costs: {}, junk: 1 }];
  assert.deepEqual(fieldPayload(rows), [{ field_id: "A", name: "Field A", crop: "potato", stage: "green_foliage",
    position: "middle", area_acres: 1.5, value_inr: 45000 }]);
  assert.equal(fieldPayload([blankField(1)])[0].field_id, undefined);
});

test("rupees use Indian grouping", () => {
  assert.equal(rupees(150000), "₹1,50,000");
});

test("photos shrink to fit 1600 px on the long side and never grow", () => {
  assert.deepEqual(fitWithin(4000, 3000), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(1080, 1920), { width: 900, height: 1600 });
  assert.deepEqual(fitWithin(800, 600), { width: 800, height: 600 });
});

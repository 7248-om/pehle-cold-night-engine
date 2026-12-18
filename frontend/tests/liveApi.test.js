import { test } from "node:test";
import assert from "node:assert/strict";
import { blankField, fieldPayload, navFor, rupees } from "../src/live/liveApi.js";

test("navigation follows the role", () => {
  assert.deepEqual(navFor("farmer").map(n => n[0]), ["tonight", "farm"]);
  assert.ok(!navFor("coordinator").some(n => n[0] === "audit"));
  assert.equal(navFor("admin").at(-1)[0], "audit");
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

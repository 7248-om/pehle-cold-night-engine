import test from "node:test";
import assert from "node:assert/strict";
import { callList } from "../src/callList.js";

test("flagged farmers come first, then by zone", () => {
  const rows = callList({ follow_up: [
    { farmer_id: "F04", name: "Dev", zone: "North fields", status: "FLAGGED" },
    { farmer_id: "F02", name: "Ravi", zone: "Market", status: "REMINDED" },
    { farmer_id: "F01", name: "Meena", zone: "Market", status: "FLAGGED" },
  ] });
  assert.deepEqual(rows.map(r => [r.order, r.name]), [[1, "Meena"], [2, "Dev"], [3, "Ravi"]]);
  assert.equal(rows[0].why, "No reply after reminder");
});

test("confirmed or cleared rows and contact fields are left out", () => {
  const rows = callList({ follow_up: [
    { farmer_id: "F07", name: "Sita", zone: "Market", status: "CONFIRMED" },
    { farmer_id: "F01", name: "Meena", zone: "Market", status: "FLAGGED", phone: "+91 00000" },
  ] });
  assert.equal(rows.length, 1);
  assert.ok(!("phone" in rows[0]));
});

test("empty input gives an empty list", () => {
  assert.deepEqual(callList(null), []);
});

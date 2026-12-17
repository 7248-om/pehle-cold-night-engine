import test from "node:test";
import assert from "node:assert/strict";
import { rerouteReason } from "../src/rerouteReason.js";

const dispatchFixture = {
  zones: [
    { zone_id: "agra-khandauli-01", name: "Market", vulnerability_score: 0.85, people_needing_shelter: 22 },
    { zone_id: "agra-khandauli-02", name: "North fields", vulnerability_score: 0.65, people_needing_shelter: 14 },
    { zone_id: "agra-khandauli-03", name: "Canal road", vulnerability_score: 0.4, people_needing_shelter: 6 },
  ],
  shelters: [
    { shelter_id: "S1", zone_id: "agra-khandauli-01", beds_total: 20, beds_occupied: 12, blankets_available: 5 },
    { shelter_id: "S2", zone_id: "agra-khandauli-02", beds_total: 18, beds_occupied: 10, blankets_available: 4 },
    { shelter_id: "S3", zone_id: "agra-khandauli-03", beds_total: 12, beds_occupied: 3, blankets_available: 7 },
  ],
  bundles: [
    { bundle_id: "B1", destination_zone_id: "agra-khandauli-01", status: "claimed" },
    { bundle_id: "B2", destination_zone_id: "agra-khandauli-02", status: "available" },
  ],
};

test("explains B2 with destination zone name and priority from zone ranking", () => {
  assert.equal(
    rerouteReason("B2", dispatchFixture, 0.75),
    "B2 is the next open bundle, going to North fields (priority 2)."
  );
});

test("falls back cleanly when zone ranking exposure is unavailable or bundle is missing", () => {
  assert.equal(
    rerouteReason("B2", dispatchFixture, undefined),
    "B2 is the next open bundle, going to North fields."
  );
  assert.equal(rerouteReason("B9", dispatchFixture, 0.75), "Suggested instead: B9.");
  assert.equal(rerouteReason(null, dispatchFixture, 0.75), null);
});

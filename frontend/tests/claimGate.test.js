import test from "node:test";
import assert from "node:assert/strict";
import { canClaim, claimLockMessage } from "../src/claimGate.js";

test("disables claims in forecast mode until volunteer window is OPEN", () => {
  assert.equal(canClaim(null, false), false);
  assert.equal(canClaim(undefined, false), false);
  assert.equal(canClaim({ audience: "volunteer", timing_state: "WAITING" }, false), false);
  assert.equal(canClaim({ audience: "volunteer", timing_state: "EXPIRED" }, false), false);
  assert.equal(canClaim({ audience: "volunteer", timing_state: "CLEARED" }, false), false);
  assert.equal(canClaim({ audience: "volunteer", timing_state: "OPEN" }, false), true);
});

test("keeps scripted practice able to claim at any time", () => {
  assert.equal(canClaim(null, true), true);
  assert.equal(canClaim({ audience: "volunteer", timing_state: "WAITING" }, true), true);
  assert.equal(canClaim({ audience: "volunteer", timing_state: "EXPIRED" }, true), true);
});

test("returns an honest lock message when claims are disabled", () => {
  assert.equal(claimLockMessage({ timing_state: "WAITING" }, false), "Pickup window opens 03:00 IST");
  assert.equal(claimLockMessage(null, false), "Pickup window opens 03:00 IST");
  assert.equal(claimLockMessage({ timing_state: "EXPIRED" }, false), "Pickup window closed.");
  assert.equal(claimLockMessage({ timing_state: "CLEARED" }, false), "Pickup alert cleared by forecast update.");
  assert.equal(claimLockMessage({ timing_state: "OPEN" }, false), null);
  assert.equal(claimLockMessage({ timing_state: "WAITING" }, true), null);
});

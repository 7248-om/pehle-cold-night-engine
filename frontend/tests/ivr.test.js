import test from "node:test";
import assert from "node:assert/strict";
import { IVR_KEYS, ivrKey } from "../src/ivr.js";

test("1 confirms only while the alert is open and unconfirmed", () => {
  assert.equal(ivrKey("1").action, "confirm");
  assert.equal(ivrKey("1", { confirmed: true }).action, "none");
  assert.equal(ivrKey("1", { expired: true }).action, "none");
});

test("2 repeats the advisory and other keys re-read the menu", () => {
  assert.equal(ivrKey("2").action, "repeat");
  const other = ivrKey("7");
  assert.equal(other.action, "none");
  assert.match(other.message, /1 दबाएँ/);
});

test("the keypad has the twelve phone keys", () => {
  assert.equal(IVR_KEYS.length, 12);
});

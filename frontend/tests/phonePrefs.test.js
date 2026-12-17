import test from "node:test";
import assert from "node:assert/strict";
import { PHONE_PREFS, readPhoneFlag, writePhoneFlag } from "../src/phonePrefs.js";

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
  };
}

test("reads and saves simple and large-text flags like sessionStorage", () => {
  const store = memoryStorage();
  assert.equal(readPhoneFlag(PHONE_PREFS.simple, store), false);
  assert.equal(readPhoneFlag(PHONE_PREFS.largeText, store), false);

  assert.equal(writePhoneFlag(PHONE_PREFS.largeText, true, store), true);
  assert.equal(readPhoneFlag(PHONE_PREFS.largeText, store), true);
  assert.equal(readPhoneFlag(PHONE_PREFS.simple, store), false);

  assert.equal(writePhoneFlag(PHONE_PREFS.largeText, false, store), true);
  assert.equal(readPhoneFlag(PHONE_PREFS.largeText, store), false);
});

test("handles unavailable or throwing storage without failing", () => {
  const broken = {
    getItem: () => { throw new Error("SecurityError"); },
    setItem: () => { throw new Error("QuotaExceededError"); },
  };
  assert.equal(readPhoneFlag(PHONE_PREFS.largeText, broken), false);
  assert.equal(readPhoneFlag(PHONE_PREFS.largeText, null), false);
  assert.equal(writePhoneFlag(PHONE_PREFS.largeText, true, broken), false);
  assert.equal(writePhoneFlag(PHONE_PREFS.largeText, true, null), false);
});

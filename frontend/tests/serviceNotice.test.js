import test from "node:test";
import assert from "node:assert/strict";
import { errorNotice, freshness } from "../src/serviceNotice.js";

test("a stopped server offers retry in plain words", () => {
  const notice = errorNotice({ status: 0, code: "NETWORK_ERROR", message: "Failed to fetch", retryable: true });
  assert.equal(notice.title, "Cannot reach the Pehle server");
  assert.equal(notice.detail, "Failed to fetch");
  assert.equal(notice.retry, true);
  // A non-JSON reply from a dead proxy is also retryable, even without the flag.
  assert.equal(errorNotice({ status: 502, code: "BACKEND_UNAVAILABLE", message: "x" }).retry, true);
});

test("non-retryable errors keep their message but no retry button", () => {
  const notice = errorNotice({ status: 403, code: "FORBIDDEN", message: "Coordinator required.", retryable: false });
  assert.deepEqual(notice, { title: "Something went wrong", detail: "Coordinator required.", hint: null, retry: false, code: "FORBIDDEN" });
  assert.equal(errorNotice(null), null);
});

test("forecast age turns stale after three hours", () => {
  assert.deepEqual(freshness(15), { level: "fresh", label: "15 min old" });
  assert.deepEqual(freshness(180), { level: "fresh", label: "3 h old" });
  assert.equal(freshness(181).level, "stale");
  assert.equal(freshness(245).label, "4 h 5 min old · check the forecast feed before acting");
  assert.equal(freshness(undefined).level, "unknown");
  assert.equal(freshness(-5).level, "unknown");
});

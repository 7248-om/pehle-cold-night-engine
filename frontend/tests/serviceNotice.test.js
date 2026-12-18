import test from "node:test";
import assert from "node:assert/strict";
import { errorNotice, freshness } from "../src/serviceNotice.js";

test("a stopped server offers retry in plain words", () => {
  const notice = errorNotice({ status: 0, code: "NETWORK_ERROR", message: "Failed to fetch", retryable: true });
  assert.equal(notice.title, "Cannot reach the Pehle server");
  assert.equal(notice.detail, "Failed to fetch");
  assert.equal(notice.action, "retry");
  // A non-JSON reply from a dead proxy is also retryable, even without the flag.
  const proxy = errorNotice({ status: 502, code: "BACKEND_UNAVAILABLE", message: "Check that the Pehle server is running." });
  assert.equal(proxy.action, "retry");
  assert.equal(proxy.title, "Cannot reach the Pehle server");
  assert.equal(proxy.detail, null);
});

test("non-retryable errors keep their message but no retry button", () => {
  const notice = errorNotice({ status: 403, code: "FORBIDDEN", message: "Coordinator required.", retryable: false });
  assert.deepEqual(notice, { title: "Something went wrong", detail: "Coordinator required.", hint: null, action: null, code: "FORBIDDEN" });
  assert.equal(errorNotice(null), null);
});

test("a server restart offers a fresh run instead of a retry", () => {
  const notice = errorNotice({ status: 401, code: "UNAUTHENTICATED", message: "Select a local demo profile." });
  assert.equal(notice.title, "The local server restarted");
  assert.equal(notice.action, "restart");
  assert.equal(notice.detail, null);
});

test("forecast age turns stale after three hours", () => {
  assert.deepEqual(freshness(15), { level: "fresh", label: "15 min old" });
  assert.deepEqual(freshness(180), { level: "fresh", label: "3 h old" });
  assert.equal(freshness(181).level, "stale");
  assert.equal(freshness(245).label, "4 h 5 min old · check the forecast feed before acting");
  assert.equal(freshness(undefined).level, "unknown");
  assert.equal(freshness(-5).level, "unknown");
});

test("expired saved replay offers a new run", () => {
  assert.equal(errorNotice({ code: "REPLAY_EXPIRED" }).action, "restart");
});

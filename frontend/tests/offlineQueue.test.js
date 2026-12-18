import test from "node:test";
import assert from "node:assert/strict";
import { enqueueTap, replayQueue, syncSummary } from "../src/offlineQueue.js";

const tap = { alertId: "A07", farmerId: "F07", tappedAt: "21:15" };

test("taps queue in order with a sequence number", () => {
  const q = enqueueTap(enqueueTap([], tap), tap);
  assert.deepEqual(q.map(t => t.seq), [1, 2]);
});

test("replaying two taps against an idempotent server records one confirmation", async () => {
  const store = new Map();
  const send = async t => {
    if (!store.has(t.alertId)) store.set(t.alertId, { alert_id: t.alertId, confirmed_at: `T${store.size + 1}` });
    return store.get(t.alertId);
  };
  const results = await replayQueue(enqueueTap(enqueueTap([], tap), tap), send);
  assert.deepEqual(syncSummary(results),
    { taps: 2, sent: 2, failed: 0, confirmations: 1, deduplicated: true, confirmedAt: "T1" });
});

test("a failed send is reported and does not stop the rest", async () => {
  let calls = 0;
  const send = async t => { calls += 1; if (calls === 1) throw new Error("down"); return { alert_id: t.alertId, confirmed_at: "T1" }; };
  const summary = syncSummary(await replayQueue(enqueueTap(enqueueTap([], tap), tap), send));
  assert.equal(summary.failed, 1);
  assert.equal(summary.sent, 1);
});

test("a server that recorded a second timestamp would be flagged", () => {
  const results = [
    { ok: true, confirmation: { alert_id: "A07", confirmed_at: "T1" } },
    { ok: true, confirmation: { alert_id: "A07", confirmed_at: "T2" } },
  ];
  assert.equal(syncSummary(results).deduplicated, false);
});

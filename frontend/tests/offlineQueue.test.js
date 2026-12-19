import test from "node:test";
import assert from "node:assert/strict";
import {
  clearPrivateData,
  enqueueTap,
  FARM_OBS_KEY,
  loadOfflinePlan,
  LOGIN_KEY,
  OFFLINE_SCHEDULE_KEY,
  PENDING_TAPS_KEY,
  pendingAfterSync,
  queueFieldCompletion,
  replayQueue,
  restoreQueue,
  saveOfflinePlan,
  syncOfflineFieldCompletions,
  syncSummary,
} from "../src/offlineQueue.js";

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

test("reload restores only this replay and sync retains unsent alerts", () => {
  const other = { ...tap, alertId: "A08", farmerId: "F08" };
  const storage = { getItem: () => JSON.stringify({ runId: "R1", taps: [tap, other] }) };
  assert.deepEqual(restoreQueue(storage, "R1"), [tap, other]);
  assert.deepEqual(restoreQueue(storage, "R2"), []);
  assert.deepEqual(pendingAfterSync([{ tap, ok: false }, { tap, ok: true }, { tap: other, ok: false }]), [other]);
});

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: k => { map.delete(k); },
    dump: () => Object.fromEntries(map.entries()),
  };
}

test("persistent offline plan survives reopen, syncs one completion once, and clears on sign-out", async () => {
  const persistent = memoryStorage({ [LOGIN_KEY]: "F07", "pehle.lang": "hi" });
  const tab = memoryStorage({ [PENDING_TAPS_KEY]: "stale" });
  const night = {
    plan_id: "P1",
    revision: 3,
    now: "2026-01-15T05:00:00+05:30",
    tasks: [{ field_id: "A", action: "cover" }],
    completed: {},
  };

  saveOfflinePlan(persistent, "R1", night, "hi");
  const afterQueue1 = queueFieldCompletion(persistent, loadOfflinePlan(persistent, "F07"), "A");
  const afterQueue2 = queueFieldCompletion(persistent, afterQueue1, "A");
  assert.deepEqual(afterQueue2.pending, ["A"]);

  // Simulate closing and reopening the browser offline: fresh memory, only persistent storage remains.
  const reopened = loadOfflinePlan(persistent, "F07");
  assert.equal(reopened.night.plan_id, "P1");
  assert.deepEqual(reopened.pending, ["A"]);

  // Even if duplicate entries somehow existed, sync sends A exactly once.
  const calls = [];
  const res = await syncOfflineFieldCompletions(
    persistent,
    { ...reopened, pending: ["A", "A"] },
    async payload => {
      calls.push(payload);
      return { ...payload, ...night, revision: 4, completed: { A: "2026-01-15T05:00:00+05:30" } };
    }
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { runId: "R1", revision: 3, fieldId: "A" });
  assert.deepEqual(res.sent, ["A"]);
  assert.deepEqual(res.saved.pending, []);
  assert.equal(res.failed, null);

  // Re-running sync does nothing once A is recorded.
  const second = await syncOfflineFieldCompletions(persistent, res.saved, async () => {
    throw new Error("should not resend");
  });
  assert.deepEqual(second.sent, []);

  // Sign-out wipes private farm keys from both storages, keeping UI language pref.
  persistent.setItem(FARM_OBS_KEY, "[]");
  persistent.setItem(PENDING_TAPS_KEY, "{}");
  clearPrivateData(persistent, tab);
  assert.equal(persistent.getItem(OFFLINE_SCHEDULE_KEY), null);
  assert.equal(persistent.getItem(LOGIN_KEY), null);
  assert.equal(persistent.getItem(PENDING_TAPS_KEY), null);
  assert.equal(persistent.getItem(FARM_OBS_KEY), null);
  assert.equal(tab.getItem(PENDING_TAPS_KEY), null);
  assert.equal(persistent.getItem("pehle.lang"), "hi");
});

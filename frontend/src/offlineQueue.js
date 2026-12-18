// Simulated offline queue (N09). Done taps made with the network switched off wait here.
// Sync replays every tap; confirmation is idempotent, so repeats return the original record.
export function enqueueTap(queue, { alertId, farmerId, tappedAt }) {
  return [...queue, { alertId, farmerId, tappedAt, seq: queue.length + 1 }];
}

// Send queued taps one at a time, in order. `send` returns the server's confirmation.
export async function replayQueue(queue, send) {
  const results = [];
  for (const tap of queue) {
    try {
      results.push({ tap, ok: true, confirmation: await send(tap) });
    } catch (error) {
      results.push({ tap, ok: false, error });
    }
  }
  return results;
}

export function syncSummary(results) {
  const ok = results.filter(r => r.ok);
  const byAlert = new Map();
  for (const r of ok) {
    const times = byAlert.get(r.confirmation.alert_id) ?? new Set();
    times.add(r.confirmation.confirmed_at);
    byAlert.set(r.confirmation.alert_id, times);
  }
  return {
    taps: results.length,
    sent: ok.length,
    failed: results.length - ok.length,
    confirmations: byAlert.size,
    // Every repeat for an alert came back with the same timestamp: no duplicate was recorded.
    deduplicated: [...byAlert.values()].every(times => times.size === 1),
    confirmedAt: ok[0]?.confirmation.confirmed_at ?? null,
  };
}

// Scope pending taps to one replay and one browser tab. Never carry them into Reset.
export function restoreQueue(storage, runId) {
  try {
    const saved = JSON.parse(storage.getItem("pehle.pending"));
    return saved?.runId === runId && Array.isArray(saved.taps) ? saved.taps : [];
  } catch {
    return [];
  }
}

export function pendingAfterSync(results) {
  const recorded = new Set(results.filter(r => r.ok).map(r => r.tap.alertId));
  return results.filter(r => !r.ok && !recorded.has(r.tap.alertId)).map(r => r.tap);
}

// Simulated offline queue (N09) and persistent offline farm work helpers (Phase 2).
// Sync replays every tap; confirmation is idempotent, so repeats return the original record.
export const OFFLINE_SCHEDULE_KEY = "pehle.offline.schedule";
export const LOGIN_KEY = "pehle.demo.login";
export const PENDING_TAPS_KEY = "pehle.pending";
export const FARM_OBS_KEY = "pehle.farm.observations";
export const PRIVATE_STORAGE_KEYS = [
  OFFLINE_SCHEDULE_KEY,
  LOGIN_KEY,
  PENDING_TAPS_KEY,
  "pehle.demo.farmer",
  "pehle.alerts.v2",
  FARM_OBS_KEY,
];

function uniqueFieldIds(list, completed = {}) {
  const seen = new Set();
  const out = [];
  for (const id of Array.isArray(list) ? list : []) {
    if (typeof id !== "string" || !id || seen.has(id) || completed[id]) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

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

// Scope pending taps to one replay. Never carry them into Reset.
export function restoreQueue(storage, runId) {
  try {
    const saved = JSON.parse(storage.getItem(PENDING_TAPS_KEY));
    return saved?.runId === runId && Array.isArray(saved.taps) ? saved.taps : [];
  } catch {
    return [];
  }
}

export function pendingAfterSync(results) {
  const recorded = new Set(results.filter(r => r.ok).map(r => r.tap.alertId));
  return results.filter(r => !r.ok && !recorded.has(r.tap.alertId)).map(r => r.tap);
}

// Persistent farm schedule helpers (default to localStorage so closing the browser keeps the plan).
export function saveOfflinePlan(storage, runId, night, lang) {
  if (!storage || !night || night.read_only) return null;
  try {
    if (!night.plan_id) {
      storage.removeItem(OFFLINE_SCHEDULE_KEY);
      return null;
    }
    const old = JSON.parse(storage.getItem(OFFLINE_SCHEDULE_KEY));
    const pending = old?.runId === runId && old.night?.plan_id === night.plan_id
      ? uniqueFieldIds(old.pending, night.completed ?? {})
      : [];
    const next = { runId, night, lang, pending };
    storage.setItem(OFFLINE_SCHEDULE_KEY, JSON.stringify(next));
    return next;
  } catch {
    return null;
  }
}

export function loadOfflinePlan(storage, expectedFarmerId = "F07") {
  if (!storage) return null;
  try {
    if (storage.getItem(LOGIN_KEY) !== expectedFarmerId) return null;
    const raw = storage.getItem(OFFLINE_SCHEDULE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.runId || !parsed?.night?.plan_id) return null;
    return {
      ...parsed,
      pending: uniqueFieldIds(parsed.pending, parsed.night.completed ?? {}),
    };
  } catch {
    return null;
  }
}

export function queueFieldCompletion(storage, saved, fieldId) {
  if (!saved || !fieldId) return saved;
  const completed = saved.night?.completed ?? {};
  const pending = uniqueFieldIds([...(saved.pending ?? []), fieldId], completed);
  const next = { ...saved, pending };
  if (storage) storage.setItem(OFFLINE_SCHEDULE_KEY, JSON.stringify(next));
  return next;
}

// Sync each unique queued field completion at most once. Already-completed fields are dropped without re-sending.
export async function syncOfflineFieldCompletions(storage, saved, sendDone) {
  if (!saved) return { saved: null, sent: [], failed: null };
  let current = {
    ...saved,
    pending: uniqueFieldIds(saved.pending, saved.night?.completed ?? {}),
  };
  const sent = [];
  const queue = [...current.pending];
  const seen = new Set();
  for (const fieldId of queue) {
    if (seen.has(fieldId) || current.night?.completed?.[fieldId]) {
      current = { ...current, pending: current.pending.filter(id => id !== fieldId) };
      if (storage) storage.setItem(OFFLINE_SCHEDULE_KEY, JSON.stringify(current));
      continue;
    }
    seen.add(fieldId);
    try {
      const updatedNight = await sendDone({
        runId: current.runId,
        revision: current.night.revision,
        fieldId,
      });
      const remaining = uniqueFieldIds(
        current.pending.filter(id => id !== fieldId),
        updatedNight?.completed ?? {}
      );
      current = { ...current, night: updatedNight, pending: remaining };
      if (storage) storage.setItem(OFFLINE_SCHEDULE_KEY, JSON.stringify(current));
      sent.push(fieldId);
    } catch (error) {
      return { saved: current, sent, failed: error };
    }
  }
  return { saved: current, sent, failed: null };
}

export function clearPrivateData(...storages) {
  for (const storage of storages) {
    if (!storage?.removeItem) continue;
    for (const storageKey of PRIVATE_STORAGE_KEYS) {
      try {
        storage.removeItem(storageKey);
      } catch {
        // Ignore unavailable storage errors while wiping remaining keys.
      }
    }
  }
}

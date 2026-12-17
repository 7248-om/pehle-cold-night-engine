// Group SDK trace entries for display. Writes come first because they change state.
const WRITES = new Set(["TransactWriteItems", "PutItem", "UpdateItem", "DeleteItem", "BatchWriteItem", "PutObject"]);

export function summarizeTrace(entries) {
  const groups = new Map();
  for (const e of entries) {
    const key = `${e.service} ${e.operation}`;
    const group = groups.get(key) ?? { service: e.service, operation: e.operation, count: 0, failed: 0, codes: [] };
    group.count += 1;
    if (e.error || e.status >= 400) {
      group.failed += 1;
      for (const code of [e.error, ...(e.reasons ?? [])]) {
        if (code && !group.codes.includes(code)) group.codes.push(code);
      }
    }
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(g => ({ ...g, write: WRITES.has(g.operation) }))
    .sort((a, b) => Number(b.write) - Number(a.write) || b.count - a.count || a.operation.localeCompare(b.operation));
}

// Printable call list for the coordinator: who to reach, in what order, and why.
// Names and zones only. Contact details are never included.
const STATUS_RANK = { FLAGGED: 0, REMINDED: 1, SENT: 2 };
const STATUS_WORDS = {
  FLAGGED: "No reply after reminder",
  REMINDED: "Reminder sent, no reply yet",
  SENT: "Alert sent, no reply yet",
};

export function callList(dashboard, dispatch) {
  const zones = dispatch?.zones ?? [];
  const vulnerability = name => zones.find(z => z.name === name)?.vulnerability_score ?? 0;
  return (dashboard?.follow_up ?? [])
    .filter(row => row.status in STATUS_RANK)
    .map(row => ({
      farmerId: row.farmer_id,
      name: row.name ?? row.farmer_id,
      zone: row.zone ?? "Unknown zone",
      status: row.status,
      why: STATUS_WORDS[row.status],
      vulnerability: vulnerability(row.zone),
    }))
    .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status]
      || b.vulnerability - a.vulnerability
      || a.zone.localeCompare(b.zone)
      || a.name.localeCompare(b.name))
    .map((row, i) => ({ ...row, order: i + 1 }));
}

// All demo zones share the replay's unadjusted air exposure signal.
export function rankZones({ zones, shelters }, exposure) {
  const fraction = x => Number.isFinite(x) && x >= 0 && x <= 1;
  const count = x => Number.isInteger(x) && x >= 0;
  if (!fraction(exposure) || !Array.isArray(zones) || !Array.isArray(shelters)) return [];
  const ranked = [];
  for (const zone of zones) {
    const { people_needing_shelter: arrivals, vulnerability_score: vulnerability } = zone;
    if (!count(arrivals) || !fraction(vulnerability)) return [];
    let beds = 0, blankets = 0;
    for (const s of shelters.filter(s => s.zone_id === zone.zone_id)) {
      if (![s.beds_total, s.beds_occupied, s.blankets_available].every(count)) return [];
      beds += Math.max(0, s.beds_total - s.beds_occupied);
      blankets += s.blankets_available;
    }
    const bedGap = Math.max(0, arrivals - beds);
    const blanketGap = Math.max(0, arrivals - blankets);
    const gap = arrivals ? (bedGap + blanketGap) / (2 * arrivals) : 0;
    const score = Math.round(30 * exposure + 30 * vulnerability + 40 * gap);
    ranked.push({ id: zone.zone_id, name: zone.name, arrivals, beds, blankets,
      vulnerability, bedGap, blanketGap, score,
      risk: score >= 65 ? "High" : score >= 40 ? "Moderate" : "Low" });
  }
  return ranked.sort((a, b) => b.score - a.score || b.bedGap - a.bedGap ||
    b.blanketGap - a.blanketGap || a.id.localeCompare(b.id));
}

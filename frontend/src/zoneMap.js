// Schematic layout for the zone map (T6.3). Positions come from the fictional zone coordinates,
// stretched to fill the drawing, so the map shows relative placement only, not distance.
export function zoneMap(dispatch, plan, { width = 600, height = 320, pad = 70 } = {}) {
  const zones = dispatch?.zones ?? [];
  if (!zones.length) return { zones: [], points: [], arrows: [] };
  const lats = zones.map(z => z.lat).filter(Number.isFinite);
  const lons = zones.map(z => z.lon).filter(Number.isFinite);
  const span = (v, lo, hi, a, b) => hi > lo ? a + (v - lo) / (hi - lo) * (b - a) : (a + b) / 2;
  const [minLat, maxLat, minLon, maxLon] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  const ranked = new Map((plan?.zones ?? []).map(z => [z.id, z]));

  const placed = zones.map((z, i) => {
    const known = Number.isFinite(z.lat) && Number.isFinite(z.lon);
    const r = ranked.get(z.zone_id) ?? {};
    return {
      id: z.zone_id,
      name: z.name,
      x: known ? span(z.lon, minLon, maxLon, pad, width - pad) : pad + i * (width - 2 * pad) / Math.max(1, zones.length - 1),
      // North is up: higher latitude, smaller y.
      y: known ? span(z.lat, minLat, maxLat, height - pad, pad) : height / 2,
      risk: r.risk ?? null,
      vulnerability: z.vulnerability_score,
      short: r.unmet ?? null,
    };
  });
  const byId = new Map(placed.map(z => [z.id, z]));

  const pointsIn = new Map();
  const points = (dispatch.points ?? dispatch.collection_points ?? []).map(p => {
    const zone = byId.get(p.zone_id);
    const k = pointsIn.get(p.zone_id) ?? 0;
    pointsIn.set(p.zone_id, k + 1);
    return { id: p.point_id, name: p.name, x: (zone?.x ?? width / 2) + 46 + 14 * k, y: (zone?.y ?? height / 2) + 34 + 18 * k };
  });
  const pointById = new Map(points.map(p => [p.id, p]));

  const arrows = (dispatch.bundles ?? []).map(b => {
    const from = pointById.get(b.point_id);
    const to = byId.get(b.destination_zone_id);
    if (!from || !to) return null;
    return { id: b.bundle_id, status: b.status, quantity: b.quantity, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y },
      sameZone: (dispatch.points ?? dispatch.collection_points ?? []).find(p => p.point_id === b.point_id)?.zone_id === b.destination_zone_id };
  }).filter(Boolean);

  return { zones: placed, points, arrows };
}

export const STATUS_STYLE = {
  available: { label: "planned", dash: "6 5" },
  claimed: { label: "reserved", dash: "" },
  picked_up: { label: "picked up", dash: "" },
};

// Schematic layout for the zone map (T6.3). Zones keep only their relative order from the fictional
// coordinates: west to east in a row on wide screens, north to south in a column on phones.
// Bundle routes curve away from the zones so they never cross a zone circle.
export function zoneMap(dispatch, plan, { width = 600, height = 320, vertical = false } = {}) {
  const zones = dispatch?.zones ?? [];
  if (!zones.length) return { zones: [], points: [], arrows: [] };
  const ranked = new Map((plan?.zones ?? []).map(z => [z.id, z]));
  const key = z => vertical ? -(z.lat ?? 0) : (z.lon ?? 0);
  const ordered = zones.map((z, i) => ({ z, i })).sort((a, b) => key(a.z) - key(b.z) || a.i - b.i).map(x => x.z);

  const n = ordered.length;
  const along = i => n === 1 ? 0.5 : (i + 0.5) / n;
  const placed = ordered.map((z, i) => {
    const r = ranked.get(z.zone_id) ?? {};
    return {
      id: z.zone_id,
      name: z.name,
      x: vertical ? width * 0.3 : width * along(i),
      y: vertical ? 40 + (height - 80) * along(i) : height * 0.3,
      risk: r.risk ?? null,
      vulnerability: z.vulnerability_score,
      short: r.unmet ?? null,
    };
  });
  const byId = new Map(placed.map(z => [z.id, z]));

  const pointsIn = new Map();
  const points = (dispatch.points ?? dispatch.collection_points ?? []).map(p => {
    const zone = byId.get(p.zone_id) ?? { x: width / 2, y: height / 2 };
    const k = pointsIn.get(p.zone_id) ?? 0;
    pointsIn.set(p.zone_id, k + 1);
    return vertical
      ? { id: p.point_id, name: p.name, x: zone.x + 48, y: zone.y + 8 + 34 * k }
      : { id: p.point_id, name: p.name, x: zone.x - 30 + 40 * k, y: zone.y + 78 };
  });
  const pointById = new Map(points.map(p => [p.id, p]));

  // One route per collection point and destination; bundles on the same route share a label.
  const zoneOfPoint = new Map((dispatch.points ?? dispatch.collection_points ?? []).map(p => [p.point_id, p.zone_id]));
  const routes = new Map();
  for (const b of dispatch.bundles ?? []) {
    const from = pointById.get(b.point_id);
    const to = byId.get(b.destination_zone_id);
    if (!from || !to) continue;
    const id = `${b.point_id}>${b.destination_zone_id}`;
    const route = routes.get(id) ?? { id, from: { x: from.x, y: from.y }, to: { x: to.x, y: to.y }, toName: to.name,
      pointId: b.point_id, sameZone: zoneOfPoint.get(b.point_id) === b.destination_zone_id, bundles: [] };
    route.bundles.push({ id: b.bundle_id, status: b.status, quantity: b.quantity });
    routes.set(id, route);
  }
  let lane = 0;
  const arrows = [...routes.values()].map(r => {
    // Curve through a control point outside the line of zones: right of the column, or below the row.
    const control = r.sameZone ? null : vertical
      ? { x: width - 18 - 14 * lane, y: (r.from.y + r.to.y) / 2 }
      : { x: (r.from.x + r.to.x) / 2, y: height - 18 - 14 * lane };
    if (control) lane += 1;
    return { ...r, control, status: r.bundles.some(x => x.status !== "available") ? "moving" : "available" };
  });

  return { zones: placed, points, arrows };
}

export const STATUS_WORDS = { available: "planned", claimed: "reserved", picked_up: "picked up", delivered: "delivered", verified: "received" };
export const routeLabel = route => route.bundles.map(b => `${b.id} ${STATUS_WORDS[b.status] ?? b.status}`).join(", ");

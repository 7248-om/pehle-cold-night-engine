import { rankZones } from "./zoneRanking.js";

export function blanketPlan(dispatch, forecast) {
  const triggers = forecast.decisions.filter(d =>
    ["shelter", "volunteer"].includes(d.audience) && d.first_crossing);
  if (!triggers.length) return { phase: "Waiting" };
  const open = audience => triggers.some(d => d.audience === audience && d.timing_state === "OPEN");
  const phase = open("volunteer") ? "Pickup open" : open("shelter") ? "Prepare stock" : "Window closed";
  const zones = rankZones(dispatch, forecast.zone_p_event);
  if (!zones.length) return { phase: "Data unavailable" };

  const points = (dispatch.points ?? dispatch.collection_points).map(point => {
    const stock = dispatch.stock.filter(s => s.point_id === point.point_id && s.item_type === "blanket");
    const quantity = stock.reduce((sum, s) => sum + s.quantity, 0);
    return { id: point.point_id, name: point.name, quantity, remaining: quantity };
  });
  const routes = [];
  for (const zone of zones) {
    zone.unmet = zone.blanketGap;
    const bundles = dispatch.bundles.filter(b =>
      b.destination_zone_id === zone.id && b.item_type === "blanket" && Number.isInteger(b.quantity) && b.quantity > 0);
    // Claims already reduced point stock. Count their expected delivery before new allocations.
    for (const status of ["picked_up", "claimed", "available"]) {
      for (const b of bundles.filter(b => b.status === status)) {
        const point = points.find(p => p.id === b.point_id);
        if (!point) continue;
        if (status === "available") {
          if (point.remaining < b.quantity || zone.unmet < b.quantity) continue;
          point.remaining -= b.quantity;
        }
        zone.unmet = Math.max(0, zone.unmet - b.quantity);
        routes.push({ id: b.bundle_id, from: point.name, to: zone.name, quantity: b.quantity, status });
      }
    }
  }
  const needed = zones.reduce((sum, z) => sum + z.blanketGap, 0);
  const unmet = zones.reduce((sum, z) => sum + z.unmet, 0);
  return { phase, points, routes, zones, needed, unmet, covered: needed - unmet };
}

import { rankZones } from "./zoneRanking.js";

// Explain why a fallback bundle is suggested after a claim conflict using existing dispatch and ranking data.
export function rerouteReason(bundleId, dispatch, exposure) {
  if (!bundleId) return null;
  const bundle = dispatch?.bundles?.find(b => b.bundle_id === bundleId);
  if (!bundle) return `Suggested instead: ${bundleId}.`;

  const ranked = rankZones(dispatch ?? {}, exposure);
  const priorityIndex = ranked.findIndex(z => z.id === bundle.destination_zone_id);
  const zoneName = ranked[priorityIndex]?.name
    ?? dispatch?.zones?.find(z => z.zone_id === bundle.destination_zone_id)?.name
    ?? bundle.destination_zone_id;

  if (priorityIndex >= 0) {
    return `${bundleId} is the next open bundle, going to ${zoneName} (priority ${priorityIndex + 1}).`;
  }
  if (zoneName) {
    return `${bundleId} is the next open bundle, going to ${zoneName}.`;
  }
  return `${bundleId} is the next open bundle.`;
}

import React from "react";
import { Button, Icon } from "./ui/index.jsx";
import { VOLUNTEERS, clockIst } from "./format.js";
import { rerouteReason } from "./rerouteReason.js";

// Two volunteers try to reserve the same bundle at once. The store accepts one conditional write
// and refuses the other, which is then offered the next open bundle.
export default function RaceView({ dispatch, exposure, outcome, canRace, allowed, busy, onRace }) {
  const b1 = dispatch.bundles.find(b => b.bundle_id === "B1");
  const point = (dispatch.points ?? dispatch.collection_points ?? []).find(p => p.point_id === b1?.point_id);
  const zone = dispatch.zones.find(z => z.zone_id === b1?.destination_zone_id);
  if (!b1) return null;
  const result = id => {
    if (!outcome) return null;
    if (outcome.winner?.volunteerId === id) return "won";
    if (outcome.losers.some(l => l.volunteerId === id)) return "lost";
    return null;
  };
  const racer = id => {
    const r = result(id);
    const loser = outcome?.losers.find(l => l.volunteerId === id);
    return (
      <article className="racer" data-result={r ?? undefined} aria-label={`${VOLUNTEERS[id]} (${id})`}>
        <div className="racer-name">
          <Icon name={r === "won" ? "check" : r === "lost" ? "close" : "volunteer"} size={20} />
          {VOLUNTEERS[id]} <span className="fine">{id}</span>
        </div>
        {!r && <p className="muted">Ready to reserve B1</p>}
        {r === "won" && <p><strong>Reserved B1</strong> at {clockIst(outcome.winner.claimedAt)} IST. Stock at {point?.name} drops by {b1.quantity}.</p>}
        {r === "lost" && <>
          <p><strong>Refused:</strong> B1 was already reserved.</p>
          {loser.alternative
            ? <p className="reroute"><Icon name="arrow" size={16} /> {rerouteReason(loser.alternative, dispatch, exposure)}</p>
            : <p>No stocked bundles remain.</p>}
        </>}
      </article>
    );
  };
  return (
    <div className="stack" data-story-focus="race">
      <div className="race">
        {racer("V1")}
        <div className="race-target">
          <span>Bundle</span>
          <strong>B1</strong>
          <span>{b1.quantity} {b1.item_type}s · {point?.name} → {zone?.name}</span>
        </div>
        {racer("V2")}
      </div>
      {canRace && (
        <Button variant="primary" className="btn-lg" disabled={busy || !allowed} onClick={onRace}>
          Race Isha and Kabir for B1
        </Button>
      )}
    </div>
  );
}

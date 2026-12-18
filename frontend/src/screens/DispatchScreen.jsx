import React from "react";
import ZoneRanking from "../ZoneRanking.jsx";
import BlanketPlan from "../BlanketPlan.jsx";
import ZoneMap from "../ZoneMap.jsx";
import Fulfillment from "../Fulfillment.jsx";
import RaceView from "../RaceView.jsx";
import { Button, EmptyState, Section, Skeleton } from "../ui/index.jsx";
import { ROLES } from "../replayConfig.js";
import { VOLUNTEERS } from "../format.js";
import { rerouteReason } from "../rerouteReason.js";

const RESERVED = new Set(["claimed", "picked_up", "delivered", "verified"]);
const PIPELINE = [["claimed", "Reserved"], ["picked_up", "Picked up"], ["delivered", "Delivered"], ["verified", "Received"]];
const STATUS_ORDER = ["available", "claimed", "picked_up", "delivered", "verified"];

function Pipeline({ status }) {
  const at = STATUS_ORDER.indexOf(status);
  return (
    <span className="pipeline" aria-label={`Status: ${status.replace("_", " ")}`}>
      {PIPELINE.map(([s, label]) => <span key={s} data-on={STATUS_ORDER.indexOf(s) <= at ? "true" : undefined}>{label}</span>)}
    </span>
  );
}

export default function DispatchScreen({
  dispatch, forecast, practice, loading, busy, role, onRole, reroute, raceOutcome,
  claimsAllowed, claimNotice, volunteerDecision, onClaim, onRace, onDispatch,
}) {
  const points = dispatch?.points ?? dispatch?.collection_points ?? [];
  const zoneName = id => dispatch?.zones?.find(z => z.zone_id === id)?.name ?? id;
  const coordinator = role === "C1";
  return (
    <>
      <div className="screen-head">
        <div>
          <h2>Shelter &amp; volunteer dispatch</h2>
          <p>Need, plan, act. Blanket stock and shelter places are simulated.</p>
        </div>
        <div className="role-switch" role="group" aria-label="Acting as">
          {ROLES.map(r => (
            <button key={r} type="button" aria-pressed={role === r} disabled={busy} onClick={() => onRole(r)}>
              {VOLUNTEERS[r]} <span className="fine">{r}</span>
            </button>
          ))}
        </div>
      </div>

      {!dispatch ? (
        loading ? <Skeleton /> : (
          <Section title="Nothing to dispatch yet">
            <EmptyState title="Unavailable for this replay time"><p>Dispatch opens once the first forecast arrives at 21:00 IST.</p></EmptyState>
          </Section>
        )
      ) : (
        <>
          <Section id="need" title="1 · Need" eyebrow="Where the cold hits hardest"
            description="Zones ranked by exposure and vulnerability, and how far planned bundles cover the blanket gap.">
            <div className="stack" data-story-focus="need">
              <BlanketPlan dispatch={dispatch} forecast={forecast} />
              <ZoneRanking dispatch={dispatch} forecast={forecast} />
            </div>
          </Section>

          <Section id="plan" title="2 · Plan" eyebrow="Routes from stock to shelters">
            <ZoneMap dispatch={dispatch} forecast={forecast} />
          </Section>

          <Section id="act" title="3 · Act" eyebrow={`Acting as ${VOLUNTEERS[role]}`}
            description={practice ? "Scripted practice allows claims at any time. Reserving holds stock without marking it delivered."
              : claimsAllowed ? "Pickup window is open. Reserving holds stock without marking it delivered."
                : "Claims unlock when the volunteer window opens. Reserving holds stock without marking it delivered."}>
            <div className="stack">
              {claimNotice && <p role="status" className="notice" data-tone="warn">{claimNotice}</p>}
              <RaceView dispatch={dispatch} exposure={forecast?.zone_p_event} outcome={raceOutcome}
                canRace={!coordinator && dispatch.bundles.some(b => b.bundle_id === "B1" && b.status === "available")}
                allowed={claimsAllowed} busy={busy || loading} onRace={onRace} />

              <h3 className="card-title">Bundle register</h3>
              <ul className="bundles">
                {dispatch.bundles.map(b => {
                  const canTry = !coordinator && (b.status === "available" || (b.status === "claimed" && !b.revision));
                  return (
                    <li className="bundle" key={b.bundle_id} data-suggested={reroute === b.bundle_id ? "true" : undefined}>
                      <div>
                        {reroute === b.bundle_id && (
                          <span className="bundle-suggest">
                            Suggested for {VOLUNTEERS[role] ?? role} · {rerouteReason(b.bundle_id, dispatch, forecast?.zone_p_event)}
                          </span>
                        )}
                        <span className="bundle-id">{b.bundle_id}</span>{" "}
                        <span className="bundle-route">· {b.quantity} {b.item_type}s · {points.find(p => p.point_id === b.point_id)?.name ?? b.point_id} → {zoneName(b.destination_zone_id)}</span>
                        <div className="fine">
                          {b.status === "available" ? "Open" : RESERVED.has(b.status) ? `By ${VOLUNTEERS[b.volunteer_id] ?? b.volunteer_id}` : b.status}
                        </div>
                        {b.status !== "available" && <Pipeline status={b.status} />}
                      </div>
                      {canTry && (
                        <Button variant={b.status === "claimed" ? "secondary" : "dark"} disabled={loading || busy || !claimsAllowed}
                          onClick={() => onClaim(b.bundle_id)}>
                          {b.status === "claimed" ? `Try ${b.bundle_id} as ${VOLUNTEERS[role]} (conflict test)`
                            : reroute === b.bundle_id ? `Accept ${b.bundle_id} as ${VOLUNTEERS[role]}` : `Reserve as ${VOLUNTEERS[role]}`}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>

              <Fulfillment key={role} actor={role} data={dispatch} busy={busy} submit={onDispatch}
                volunteerDecision={volunteerDecision} practice={practice} />
            </div>
          </Section>
        </>
      )}
    </>
  );
}

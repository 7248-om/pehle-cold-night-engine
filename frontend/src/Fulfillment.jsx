import React from "react";
import { canClaim, claimLockMessage } from "./claimGate.js";

const volunteers = { V1: "Isha", V2: "Kabir" };
const labels = { donated: "Donated", claimed: "Assigned", reassigned: "Reassigned", picked_up: "Picked up", delivered: "Delivered", verified: "Receipt recorded",
  approval_required: "Claims held for approval", plan_approved: "Pickup plan approved" };

export default function Fulfillment({ data, actor, busy, submit, volunteerDecision = null, practice = false }) {
  const coordinator = actor === "C1";
  const claimsOpen = canClaim(volunteerDecision, practice, data.approval);
  const lockMessage = claimLockMessage(volunteerDecision, practice, data.approval);
  const points = data.points ?? data.collection_points;
  const zone = id => data.zones.find(z => z.zone_id === id)?.name;
  const destinations = data.zones.map(z => <option key={z.zone_id} value={z.zone_id}>{z.name}</option>);
  const next = 1 + Math.max(0, ...data.bundles.map(b => /^D\d+$/.test(b.bundle_id) ? Number(b.bundle_id.slice(1)) : 0));
  // One replay tick can contain a donation, claim and several handoffs.
  const step = e => e.event === "donated" ? -1 : e.event === "claimed" ? 0 : e.revision;
  const events = [...(data.events ?? [])].sort((a, b) =>
    Date.parse(a.timestamp) - Date.parse(b.timestamp) ||
    step(a) - step(b));
  const formData = e => {
    e.preventDefault();
    return Object.fromEntries(new FormData(e.currentTarget));
  };
  return (
    <section className="fulfill">
      <h3>{coordinator ? "Coordinate deliveries" : "Your pickups"}</h3>
      {coordinator && (
        <div className="approval-gate" data-state={data.approval ?? "off"}>
          {data.approval === "awaiting_approval" ? <>
            <p role="status"><strong>Claims on hold.</strong> Volunteers cannot reserve bundles until you approve the pickup plan.</p>
            <button disabled={busy} onClick={() => submit({ action: "approve" })}>Approve pickup plan</button>
          </> : data.approval === "approved" ? <p>✓ Pickup plan approved. Volunteers can reserve bundles.</p> : <>
            <p>Optional: hold new claims until you approve the pickup plan. Can be used once per night.</p>
            <button disabled={busy} onClick={() => submit({ action: "hold" })}>Hold claims for my approval</button>
          </>}
        </div>
      )}
      {coordinator && <form onSubmit={e => {
        const values = formData(e);
        submit({ ...values, quantity: Number(values.quantity), action: "donate", bundle_id: "D" + next });
      }}>
        <label>Collection point<select name="point_id">{points.map(p =>
          <option key={p.point_id} value={p.point_id}>{p.name}</option>)}</select></label>
        <label>Destination<select name="destination_zone_id">{destinations}</select></label>
        <label>Blankets<input required type="number" min="1" max="999" defaultValue="5" name="quantity" /></label>
        <button disabled={busy}>Record donation</button>
      </form>}
      {!coordinator && events.filter(e => e.event === "reassigned" &&
        [e.previous_volunteer, e.volunteer_id].includes(actor)).map(e =>
        <p role="status" key={e.event_id}>{e.entity_id} reassigned from {volunteers[e.previous_volunteer]} to {volunteers[e.volunteer_id]} · {zone(e.previous_zone)} → {zone(e.destination_zone_id)}</p>)}
      {!coordinator && !data.bundles.some(b => b.volunteer_id === actor && ["claimed", "picked_up"].includes(b.status)) &&
        <p>{claimsOpen ? "No active pickups. Choose an open bundle in the register above." : `No active pickups. ${lockMessage}`}</p>}
      {data.bundles.filter(b => (coordinator || b.volunteer_id === actor) &&
        ["claimed", "picked_up"].includes(b.status)).map(b =>
        <div key={b.bundle_id + "-" + b.revision}>
          <p><strong>{b.bundle_id} · {b.quantity} blankets</strong> · {volunteers[b.volunteer_id]} · {points.find(p => p.point_id === b.point_id)?.name} → {zone(b.destination_zone_id)}</p>
          {coordinator ? b.status === "claimed" ?
            <form onSubmit={e => submit({ ...formData(e), action: "reassign", bundle_id: b.bundle_id, revision: b.revision ?? 0 })}>
              <label>Assign to<select name="volunteer_id" defaultValue={b.volunteer_id}>
                {Object.entries(volunteers).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select></label>
              <label>New destination<select name="destination_zone_id" defaultValue={b.destination_zone_id}>{destinations}</select></label>
              <button disabled={busy}>Reassign {b.bundle_id}</button>
            </form> : <strong>In transit</strong> :
            <button disabled={busy} onClick={() => submit({ bundle_id: b.bundle_id, revision: b.revision ?? 0,
              action: b.status === "claimed" ? "pickup" : "deliver" })}>
              {b.status === "claimed" ? "Pick up" : "Deliver"} {b.bundle_id}
            </button>}
        </div>)}
      {coordinator && data.bundles.filter(b => ["delivered", "verified"].includes(b.status)).map(b => {
        const shelterZone = zone(b.destination_zone_id);
        return (
          <div key={b.bundle_id + "-receipt-" + b.revision} className="receipt">
            <p><strong>{b.bundle_id} · {b.quantity} blankets</strong> · delivered to {shelterZone} shelter by {volunteers[b.volunteer_id]}</p>
            {b.status === "verified"
              ? <strong>✓ Shelter receipt recorded</strong>
              : <button disabled={busy} onClick={() => submit({ bundle_id: b.bundle_id, revision: b.revision ?? 0, action: "verify" })}>
                  Record shelter receipt for {b.bundle_id}
                </button>}
          </div>
        );
      })}
      <details>
        <summary>Dispatch history · {events.length} events</summary>
        <ol>{events.map(e => <li key={e.event_id}>
          {new Date(e.timestamp).toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" })} IST
          {" · "}{e.entity_id} · {labels[e.event]} by {e.actor}
          {e.previous_volunteer && <> · {e.previous_volunteer} → {e.volunteer_id} · {zone(e.previous_zone)} → </>}
          {e.destination_zone_id && <> {zone(e.destination_zone_id)} · {e.quantity} blankets</>}
        </li>)}</ol>
      </details>
    </section>
  );
}

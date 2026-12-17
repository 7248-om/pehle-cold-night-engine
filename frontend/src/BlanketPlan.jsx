import React from "react";
import { blanketPlan } from "./blanketPlan.js";

export default function BlanketPlan({ dispatch, forecast }) {
  const plan = blanketPlan(dispatch, forecast);
  return (
    <section className="blanket-plan" aria-label="Blanket distribution plan">
      <div className="zone-head">
        <h3>Blanket distribution</h3>
        <strong role="status">{plan.phase}</strong>
      </div>
      {plan.phase === "Waiting" && <p>The plan opens when shelter or volunteer risk crosses its threshold.</p>}
      {plan.routes && <>
        <p><strong>{plan.covered} of {plan.needed} covered</strong> by planned, claimed or in-transit bundles
          {" · "}<strong>{plan.unmet} still needed</strong></p>
        {plan.phase === "Window closed" && <p>Review only. The action window has ended or the risk has cleared.</p>}
        <div className="plan-points">
          {plan.points.map(p => <div key={p.id}>
            <strong>{p.name} · {p.id}</strong>
            <div>{p.quantity} in stock · {p.remaining} unallocated</div>
          </div>)}
        </div>
        <ul>
          {plan.routes.map(r => <li className="zone-head" key={r.id}>
            <span><strong>{r.id}</strong> · {r.from} → {r.to}</span>
            <strong>{r.quantity} {r.status === "picked_up" ? "in transit" : r.status === "claimed" ? "claimed" : "planned"}</strong>
          </li>)}
        </ul>
        {plan.unmet > 0 && <p>Remaining need after delivery · {plan.zones.filter(z => z.unmet > 0)
          .map(z => z.name + " " + z.unmet).join(" · ")}</p>}
      </>}
    </section>
  );
}

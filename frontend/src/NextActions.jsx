import React from "react";
import { nextActions } from "./nextActions.js";

export default function NextActions({ dashboard, dispatch, forecast }) {
  const actions = nextActions({ dashboard, dispatch, forecast });
  return (
    <section className="next-actions" aria-labelledby="next-actions-title">
      <h3 id="next-actions-title">Next actions for the coordinator</h3>
      {actions.length === 0 ? <p>Nothing needs attention right now.</p> : (
        <ol>
          {actions.map(a => (
            <li key={a.kind + a.title} data-kind={a.kind}>
              <strong>{a.title}</strong>
              <span>{a.reason}</span>
              {a.suggestion && <span className="next-suggestion">{a.suggestion}</span>}
            </li>
          ))}
        </ol>
      )}
      <small>Ordered by fixed rules shown with each item. Suggestions only; nothing is sent.</small>
    </section>
  );
}

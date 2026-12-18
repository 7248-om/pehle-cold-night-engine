import React from "react";
import { nextActions } from "./nextActions.js";
import { label } from "./coordLabels.js";

export default function NextActions({ dashboard, dispatch, forecast, lang = "en" }) {
  const actions = nextActions({ dashboard, dispatch, forecast });
  return (
    <section className="next-actions" aria-labelledby="next-actions-title" lang={lang}>
      <h3 id="next-actions-title">{label(lang, "nextActions")}</h3>
      {actions.length === 0 ? <p>Nothing needs attention right now.</p> : (
        <ol>
          {actions.map(a => (
            <li key={a.kind + a.title} data-kind={a.kind} lang="en">
              <strong>{a.title}</strong>
              <span>{a.reason}</span>
              {a.suggestion && <span className="next-suggestion">{a.suggestion}</span>}
            </li>
          ))}
        </ol>
      )}
      <small>{label(lang, "nextActionsNote")}</small>
    </section>
  );
}

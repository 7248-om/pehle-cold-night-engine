import { errorNotice } from "../serviceNotice.js";
import React, { useEffect, useState } from "react";
import { fetchFieldPlan } from "../apiClient.js";
import { money, schedule, fraction } from "../fieldPlan.js";
import { CROP_META, fieldOutcomeSummary, formatTime12 } from "../copy.js";
import FieldNightChart from "../FieldNightChart.jsx";
import { Disclosure } from "../ui/index.jsx";
import { useLang } from "../langContext.jsx";

function Allocation({ plan, change }) {
  const { chosen, skipped, greedy, resources, sensitivity } = plan;
  return (
    <section className="card stack">
      <h3>Resource plan · {money(plan.total_benefit_inr)}</h3>
      {chosen.map(o => (
        <div key={o.field_id}>
          <strong>Field {o.field_id} · {o.action} · {money(o.benefit_inr)}</strong>
          <p>{o.crew_h} crew h · {o.pump_h} pump h · {o.why}</p>
        </div>
      ))}
      {skipped.map(o => <p key={o.field_id}><b>Skip {o.field_id}</b> · {o.why}</p>)}
      {["crew", "pump"].map(kind => {
        const limit = resources[kind + "_hours"];
        const used = chosen.reduce((sum, o) => sum + o[kind + "_h"], 0);
        return (
          <div key={kind}>
            <label>
              {used} of {limit} {kind} hours used
              <progress style={{ display: "block", width: "100%", accentColor: "var(--brand)" }} value={fraction(used, limit)} max="1" />
            </label>
            <button type="button" className="btn btn-secondary" disabled={limit >= 24} onClick={() => change(kind + "Hours", limit + 1)}>
              +1 {kind} h
            </button>{" "}
            Gain {money(sensitivity["extra_" + kind + "_hour_gain_inr"])}
          </div>
        );
      })}
      <button type="button" className="btn btn-secondary" onClick={() => change()}>Reset resources</button>
      <details>
        <summary>Why this order?</summary>
        <p>Simple ranking picks {greedy.chosen.map(o => o.action + " " + o.field_id).join(", ") || "no action"} ({money(greedy.total_benefit_inr)}). Full check adds {money(plan.total_benefit_inr - greedy.total_benefit_inr)}.</p>
      </details>
    </section>
  );
}

export default function FieldPlanScreen({ runId, asOf, onReset }) {
  const { lang, t } = useLang();
  const [options, setOptions] = useState({});
  const [index, select] = useState(0);
  const [result, setResult] = useState({});
  const [retry, reload] = useState(0);

  useEffect(() => {
    if (!runId) return;
    let current = true;
    setResult(prev => ({ data: prev.runId === runId ? prev.data : undefined, runId }));
    fetchFieldPlan(runId, { asOf, ...options }).then(data => {
      if (current) setResult({ data, runId });
    }).catch(error => { if (current) setResult({ error, runId }); });
    return () => { current = false; };
  }, [runId, asOf, options, retry]);

  const { data, error } = result;
  const notice = errorNotice(error);
  const field = data?.fields?.[index];
  const change = (key, value) => setOptions(key ? { ...options, [key]: value } : { conservative: options.conservative });
  const outcome = fieldOutcomeSummary(field);

  return (
    <div className="stack" data-story-focus="fields">
      <div className="screen-head">
        <div>
          <h2>{t("fieldTitle")}</h2>
          <p>{t("fieldSub")}</p>
        </div>
      </div>

      {error ? (
        <div role="alert" className="error-panel">
          <div className="error-text">
            <strong>{notice.title}</strong> {notice.hint} {notice.detail}
          </div>
          {notice.action === "restart"
            ? <button type="button" className="btn btn-secondary" onClick={onReset}>Start a new run</button>
            : <button type="button" className="btn btn-secondary" onClick={() => reload(retry + 1)}>Retry plan</button>}
        </div>
      ) : !data ? (
        <p role="status">{t("fieldLoading")}</p>
      ) : !field ? (
        <p role="status">{t("fieldNoReport", { time: formatTime12(asOf) })}</p>
      ) : (
        <>
          <div className="crop-tabs" role="group" aria-label="Choose crop field">
            {data.fields.map((f, i) => {
              const meta = CROP_META[f.crop] || { icon: "🌱", hi: f.crop, en: f.crop };
              return (
                <button
                  key={f.field_id}
                  type="button"
                  className={"btn " + (i === index ? "btn-primary" : "btn-secondary")}
                  aria-pressed={i === index}
                  onClick={() => select(i)}
                >
                  <span aria-hidden="true">{meta.icon}</span>
                  <span>{lang === "en" ? meta.en : meta.hi}</span>
                </button>
              );
            })}
          </div>

          {outcome && (
            <section className="card field-hero" aria-label="Field recommendation">
              <div className="field-hero-icon" aria-hidden="true">{outcome.icon}</div>
              <div className="field-hero-text">
                <p className={lang === "hi" ? "field-outcome-hi" : "field-outcome-en"} lang={lang === "hi" ? "hi" : undefined}>
                  {lang === "en" ? outcome.en : outcome.hi}
                </p>
                {outcome.windowText && (
                  <p className="field-outcome-time">
                    <strong>{t("timeWindowLabel")}</strong> {outcome.windowText}
                  </p>
                )}
                {field.run && field.fuel_saved_l_estimate > 0 && (
                  <p className="small muted" style={{ margin: "0.25rem 0 0" }}>
                    {t("fuelSavedNote", { liters: field.fuel_saved_l_estimate })}
                  </p>
                )}
              </div>
            </section>
          )}

          <Disclosure summary={t("fieldDetails")} className="field-details">
            <div className="stack">
              <label className="play-safe-toggle">
                <input
                  type="checkbox"
                  checked={!!options.conservative}
                  onChange={e => change("conservative", e.target.checked)}
                />
                <span>
                  <strong>{t("playSafe")}</strong> — {t("playSafeHint")}
                </span>
              </label>

              <div className="grid-2">
                <section className="card stack">
                  <h3>Field {field.field_id} · {field.position} ground</h3>
                  <p>
                    {field.stage.replaceAll("_", " ")} · {field.score_text} · Report {formatTime12(data.forecast_fetched_at)}
                    {Date.parse(asOf) - Date.parse(data.forecast_fetched_at) > 10800000 && " · Older report"}
                  </p>
                  <p>Crop danger level {field.t_crit_c} °C · margin {field.margin_c.toFixed(2)} °C</p>
                  <FieldNightChart field={field} />
                  <strong>Frost hours · {field.windows.map(w => `${formatTime12(w.from)}–${formatTime12(w.to)}`).join(", ") || "None"}</strong>
                  <p>Pump run · {schedule(field.run)}</p>
                  {field.start_passed && <b>Start time has passed</b>}
                  {field.run && (
                    <p>
                      Compared with {field.naive_hours} h overnight, saves ~{field.fuel_saved_l_estimate} L ({money(field.fuel_saved_inr_estimate)}). {field.run.stop_rule_note}
                    </p>
                  )}
                </section>
                <Allocation plan={data.plan} change={change} />
              </div>

              <details className="card">
                <summary>{t("notesAndLimits")}</summary>
                {data.assumptions.map(a => <p key={a}>{a}</p>)}
              </details>
            </div>
          </Disclosure>
        </>
      )}
    </div>
  );
}

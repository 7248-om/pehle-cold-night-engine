import React, { useEffect, useId, useState } from "react";
import {
  adviceText,
  OUTAGES,
  resourceDiff,
  scenarioRows,
  skippedExplanationText,
  spend,
  STRATEGIES,
  taskList,
} from "../farmCompare.js";
import { money } from "../fieldPlan.js";
import { useLang } from "../langContext.jsx";
import { Button, Skeleton } from "../ui/index.jsx";

const ACTIONS = { irrigate: { en: "pump", hi: "पंप" }, cover: { en: "cover", hi: "ढकें" } };
const CHANGE_LABEL = {
  gained: { en: "Gained slot", hi: "काम जुड़ा" },
  lost: { en: "Lost slot", hi: "काम हटा" },
  switched: { en: "Changed action", hi: "काम बदला" },
  same: { en: "Same", hi: "वही" },
};

function clampHours(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(24, Math.round(n)));
}

// Read-only interactive comparison: vary crew hours, pump availability, target and outages together.
// `load` fetches one comparison; FieldPlanScreen's WhatIf passes the demo's or the live farm's.
export default function FarmCompare({ load, crewHours, pumpHours, fieldCount }) {
  const { lang, t, names, words } = useLang();
  const titleId = useId();
  const code = lang === "en" ? "en" : "hi";
  const say = (en, hi) => lang === "en" ? en : hi;

  const [target, setTarget] = useState("");
  const [pumpDown, setPumpDown] = useState("");
  const [previewCrew, setPreviewCrew] = useState(crewHours ?? null);
  const [previewPump, setPreviewPump] = useState(pumpHours ?? null);
  const [baseState, setBaseState] = useState({});
  const [prevState, setPrevState] = useState({});

  // Sync local preview controls whenever the parent's original inputs change.
  useEffect(() => {
    setPreviewCrew(crewHours ?? null);
    setPreviewPump(pumpHours ?? null);
  }, [crewHours, pumpHours]);

  // Fetch the unadjusted baseline comparison for the current original inputs.
  useEffect(() => {
    if (!load) return;
    let current = true;
    setBaseState(prev => ({ data: prev.data }));
    load({ crewHours, pumpHours, target: null, pumpDown: "" })
      .then(data => { if (current) setBaseState({ data }); })
      .catch(error => { if (current) setBaseState({ error }); });
    return () => { current = false; };
  }, [load, crewHours, pumpHours]);

  const baseData = baseState.data;
  const baseCrew = crewHours ?? baseData?.resources?.crew_hours ?? null;
  const basePump = pumpHours ?? baseData?.resources?.pump_hours ?? null;
  const effectiveCrew = previewCrew ?? baseCrew;
  const effectivePump = previewPump ?? basePump;

  const isAdjusted =
    (baseCrew != null && effectiveCrew !== baseCrew) ||
    (basePump != null && effectivePump !== basePump) ||
    target !== "" ||
    pumpDown !== "";

  // Fetch the preview comparison whenever Sita adjusts crew, pump, target or outage.
  useEffect(() => {
    if (!load || !isAdjusted) return;
    let current = true;
    setPrevState(prev => ({ data: prev.data }));
    load({
      crewHours: effectiveCrew,
      pumpHours: effectivePump,
      target: target || null,
      pumpDown,
    })
      .then(data => { if (current) setPrevState({ data }); })
      .catch(error => { if (current) setPrevState({ error }); });
    return () => { current = false; };
  }, [load, isAdjusted, effectiveCrew, effectivePump, target, pumpDown]);

  const data = isAdjusted ? (prevState.data ?? baseData) : baseData;
  const error = baseState.error || (isAdjusted ? prevState.error : null);

  if (error) return <p role="alert">{say("Comparison unavailable: ", "तुलना उपलब्ध नहीं: ")}{words(error.message)}</p>;
  if (!data) return <div role="status"><Skeleton blocks={2} /></div>;
  if (data.status !== "ok") return <p role="status">{say("No forecast yet.", "अभी पूर्वानुमान नहीं है।")}</p>;

  const diff = baseData?.status === "ok" && data?.status === "ok"
    ? resourceDiff(baseData, data, code)
    : null;

  const resetPreview = () => {
    setPreviewCrew(crewHours ?? null);
    setPreviewPump(pumpHours ?? null);
    setTarget("");
    setPumpDown("");
  };

  return <section className="stack farm-compare" aria-labelledby={titleId} data-testid="farm-compare">
    <div>
      <h3 id={titleId}>{say("Compare options", "विकल्पों की तुलना")}</h3>
      <p className="small muted">{say(
        "Same forecast for every option. Illustrative placeholder money only.",
        "हर विकल्प के लिए वही पूर्वानुमान। रकम केवल उदाहरण है।"
      )}</p>
      <p className="fc-preview-banner" role="note" data-testid="preview-only-note">
        {say(
          "Preview only — saved plan and completed tasks are untouched.",
          "केवल झलक — सहेजी गई योजना और पूरे हुए काम नहीं बदलते।"
        )}
      </p>
    </div>

    <div className="farm-inputs">
      <label>{say("Preview crew hours (0–24)", "झलक: काम के घंटे (0–24)")}
        <input
          type="number"
          min="0"
          max="24"
          step="1"
          data-testid="compare-crew-input"
          value={effectiveCrew ?? 0}
          onChange={e => setPreviewCrew(clampHours(e.target.value))}
        />
      </label>
      <label>{say("Preview pump hours (0–24)", "झलक: पंप के घंटे (0–24)")}
        <input
          type="number"
          min="0"
          max="24"
          step="1"
          data-testid="compare-pump-input"
          value={effectivePump ?? 0}
          onChange={e => setPreviewPump(clampHours(e.target.value))}
        />
      </label>
      <label>{say("Fields to protect (budget)", "कितने खेत बचाएँ (कम खर्च)")}
        <select data-testid="compare-target-select" value={target} onChange={e => setTarget(e.target.value)}>
          <option value="">{say("Same as recommended", "सुझाई योजना जितने")}</option>
          {Array.from({ length: fieldCount }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label>{say("Pump unavailable (what-if)", "पंप बंद (अगर ऐसा हो)")}
        <select data-testid="compare-outage-select" value={pumpDown} onChange={e => setPumpDown(e.target.value)}>
          <option value="">{say("Pump works all night", "पंप पूरी रात चालू")}</option>
          {OUTAGES.map(span => <option key={span} value={span}>{span.replace("-", " – ")} IST</option>)}
        </select>
      </label>
    </div>

    <div className="fc-actions">
      <Button type="button" onClick={resetPreview} disabled={!isAdjusted} data-testid="compare-reset">
        {say("Reset preview", "मूल मान लौटाएँ")}
      </Button>
      <span className="small muted" role="status">
        {isAdjusted
          ? say(
            `Comparing preview (${effectiveCrew} crew h, ${effectivePump} pump h) against original (${baseCrew} crew h, ${basePump} pump h).`,
            `झलक (${effectiveCrew} काम घंटे, ${effectivePump} पंप घंटे) बनाम मूल (${baseCrew} काम घंटे, ${basePump} पंप घंटे)।`
          )
          : say(
            `Matching original inputs (${baseCrew} crew h, ${basePump} pump h).`,
            `मूल मानों से मेल खाता है (${baseCrew} काम घंटे, ${basePump} पंप घंटे)।`
          )}
      </span>
    </div>

    {diff && (
      <section className="fc-diff card" aria-labelledby={titleId + "diff"} data-testid="resource-diff">
        <h4 id={titleId + "diff"}>{say("Which field gains or loses a slot", "किस खेत का काम जुड़ा या हटा")}</h4>
        <p className="small muted">
          {say("Original → Preview", "मूल → झलक")} · {say("Crew", "काम")}: {baseCrew} → {data.resources.crew_hours} h ·{" "}
          {say("Pump", "पंप")}: {basePump} → {data.resources.pump_hours} h ·{" "}
          {say("Benefit delta", "लाभ में अंतर")}: {diff.benefitDelta >= 0 ? "+" : ""}{money(diff.benefitDelta)}
        </p>
        <ul className="fc-diff-list">
          {diff.rows.map(row => {
            const beforeText = row.before ? ACTIONS[row.before]?.[code] ?? row.before : say("Skipped", "छोड़ा गया");
            const afterText = row.after ? ACTIONS[row.after]?.[code] ?? row.after : say("Skipped", "छोड़ा गया");
            return (
              <li key={row.field_id} data-change={row.change}>
                <div className="fc-diff-head">
                  <strong>{t("fieldLabel", { id: row.field_id })}</strong>
                  <span className="tag">{CHANGE_LABEL[row.change][code]}</span>
                  <span>{beforeText} → {afterText}</span>
                </div>
                <p className="small muted">{row.why}</p>
              </li>
            );
          })}
        </ul>
      </section>
    )}

    <div className="fc-strategies">
      {data.strategies.map(s => <article key={s.strategy} className="card fc-strategy" data-strategy={s.strategy}>
        <h4>{STRATEGIES[s.strategy][code]}</h4>
        {s.feasible ? <>
          <p><strong>{taskList(s.tasks, lang, names)}</strong></p>
          <p>{say("Estimated benefit before diesel", "डीज़ल से पहले अनुमानित लाभ")} {money(s.net_benefit_inr)} · {say("Estimated cash spend (action + diesel)", "अनुमानित खर्च (काम + डीज़ल)")} {money(spend(s))}</p>
          <p className="small muted">{s.crew_h} {say("crew h", "घंटे काम")} · {s.pump_h} {say("pump h", "घंटे पंप")}</p>
          <p className="small muted">{words(s.why)}</p>
        </> : <p role="status">{say(`No plan protects ${s.target} field(s) with these resources.`,
          `इन संसाधनों से ${s.target} खेत नहीं बच सकते।`)}</p>}
      </article>)}
    </div>

    <p className="fc-advice" data-testid="resource-advice">💡 {adviceText(data.resource_advice, lang, names)}</p>
    {data.pump_down && <p role="status">{say("Pump outage applied", "पंप बंद मानकर")} · {data.pump_down.from.slice(11, 16)}–{data.pump_down.to.slice(11, 16)} IST</p>}

    {data.skipped?.length > 0 && (
      <section className="card fc-skipped" aria-labelledby={titleId + "skip"} data-testid="skipped-explanations">
        <h4 id={titleId + "skip"}>{say("Why skipped fields wait", "छोड़े गए खेतों का कारण")}</h4>
        <ul className="fc-diff-list">
          {data.skipped.map(s => (
            <li key={s.field_id}>
              <strong>{t("fieldLabel", { id: s.field_id })}</strong>{" "}
              {lang === "en" && <span className="small muted">({s.binding_constraint ?? s.reason})</span>}
              <p className="small">{skippedExplanationText(s, code)}</p>
            </li>
          ))}
        </ul>
      </section>
    )}

    <div className="table-wrap" tabIndex={0} role="region" aria-label={say("Money and work table", "खर्च और काम की तालिका")}>
      <table className="fc-table">
        <caption>{say("Money and work on the same inputs (placeholders)", "एक ही जानकारी पर खर्च और काम (उदाहरण)")}</caption>
        <thead><tr>
          <th scope="col">{say("Option", "विकल्प")}</th><th scope="col">{say("Tasks", "काम")}</th>
          <th scope="col">{say("Action cost", "काम का खर्च")}</th><th scope="col">{say("Diesel", "डीज़ल")}</th>
          <th scope="col">{say("Crew / pump h", "काम / पंप घंटे")}</th><th scope="col">{say("Estimated benefit before diesel", "डीज़ल से पहले अनुमानित लाभ")}</th>
          <th scope="col">{say("Fits?", "संभव?")}</th>
        </tr></thead>
        <tbody>{scenarioRows(data.scenarios, code, names).map(r => <tr key={r.key}>
          <th scope="row">{r.label}</th><td>{r.tasks}</td><td>{r.cost}</td><td>{r.fuel}</td><td>{r.work}</td>
          <td>{r.benefit}</td><td>{r.feasible ? say("Yes", "हाँ") : say("No", "नहीं")}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="small muted">{data.assumptions.map(a => <p key={a}>{words(a)}</p>)}</div>
  </section>;
}

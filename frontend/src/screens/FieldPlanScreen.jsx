import FarmSchedule from "./FarmSchedule.jsx";
import FarmCompare from "./FarmCompare.jsx";
import PlantCheck from "./PlantCheck.jsx";
import MultiNightPlan from "./MultiNightPlan.jsx";
import FarmSuggestions from "./FarmSuggestions.jsx";
import FarmMap from "../FarmMap.jsx";
import NightScene from "../NightScene.jsx";
import { waitingFieldLine } from "../impactSummary.js";
import React, { useEffect, useId, useMemo, useState } from "react";
import { errorNotice, STALE_MINUTES } from "../serviceNotice.js";
import { fetchFieldComparison, fetchFieldPlan, fetchMultiNight } from "../apiClient.js";
import { DEFAULT_NIGHTS, NIGHT_CHOICES } from "../multiNight.js";
import { fieldAnswer, money, nightSpan, planSummary, schedule, usedHours } from "../fieldPlan.js";
import { CROP_META, formatTime12 } from "../copy.js";
import { ageText, captureText } from "../alertView.js";
import FieldNightChart from "../FieldNightChart.jsx";
import { Button, Disclosure, Skeleton } from "../ui/index.jsx";
import { useLang } from "../langContext.jsx";

const ACTION_ICON = { irrigate: "💧", cover: "🛡️", short: "⚠️", late: "⏰", none: "🌙", costly: "🌙" };
const POSITIONS = { low: "fieldLow", middle: "fieldMiddle", high: "fieldHigh" };
const pct = ({ left, width }) => ({ left: `${left}%`, width: `${width}%` });

function NightBar({ field, run }) {
  const { t } = useLang();
  return (
    <div className="fp-night" aria-hidden="true">
      <div className="fp-track">
        {field.windows.map(w => <span key={w.from} className="fp-frost" style={pct(nightSpan(w.from, w.to, 1))} />)}
        {run && <span className="fp-run" style={pct(nightSpan(run.start, run.stop))} />}
      </div>
      <div className="fp-ticks"><span>9 PM</span><span>2 AM</span><span>7 AM</span></div>
      <div className="fp-key">
        <span><i className="fp-frost" />{t("fieldKeyFrost")}</span>
        {run && <span><i className="fp-run" />{t("fieldKeyPump")}</span>}
      </div>
    </div>
  );
}

function FieldCard({ field, plan }) {
  const { lang, t } = useLang();
  const { kind, run, frostFrom } = fieldAnswer(field, plan);
  const crop = CROP_META[field.crop];
  const titleId = useId();
  return (
    <article className="fp-card" data-kind={kind} aria-labelledby={titleId}>
      <header>
        <span className="fp-crop" aria-hidden="true">{crop?.icon ?? "🌱"}</span>
        <div>
          <h3 id={titleId}>{crop?.[lang === "en" ? "en" : "hi"] ?? field.crop}</h3>
          <span>{t("fieldLabel", { id: field.field_id })} · {t(POSITIONS[field.position])}</span>
        </div>
      </header>
      <p className="fp-do"><span aria-hidden="true">{ACTION_ICON[kind]}</span> {t(`fieldDo_${kind}`)}</p>
      {run && <p className="fp-time">{formatTime12(run.start)} – {formatTime12(run.stop)}
        <span>{t("fieldHours", { n: run.hours })}</span></p>}
      {frostFrom && <p className="fp-why">{t("fieldFrostFrom", { time: formatTime12(frostFrom) })}</p>}
      {frostFrom ? <NightBar field={field} run={run} /> : <p className="fp-why">{t("fieldNoFrost")}</p>}
    </article>
  );
}

function Stepper({ kind, icon, plan, onChange }) {
  const { t } = useLang();
  const limit = plan.resources[`${kind}_hours`];
  const gain = plan.sensitivity[`extra_${kind}_hour_gain_inr`];
  const label = t(`fieldHave_${kind}`);
  return (
    <div className="fp-have">
      <span className="fp-have-icon" aria-hidden="true">{icon}</span>
      <div className="fp-have-text">
        <strong>{label}</strong>
        <span>{t("fieldUsed", { used: usedHours(plan, kind), limit })}</span>
      </div>
      <div className="fp-stepper" role="group" aria-label={label}>
        <button type="button" aria-label={t("fieldLess", { what: label })} disabled={limit <= 0} onClick={() => onChange(limit - 1)}>−</button>
        <output aria-live="polite">{limit}</output>
        <button type="button" aria-label={t("fieldMore", { what: label })} disabled={limit >= 24} onClick={() => onChange(limit + 1)}>+</button>
      </div>
      {gain > 0 && <p className="fp-tip">💡 {t("fieldTip", { gain: money(gain) })}</p>}
    </div>
  );
}

function Numbers({ data, asOf }) {
  const { lang, t, words, live } = useLang();
  const [index, select] = useState(0);
  const { plan } = data;
  const field = data.fields[index] ?? data.fields[0];
  const simpler = plan.total_benefit_inr - plan.greedy.total_benefit_inr;
  return (
    <div className="stack">
      <div className="crop-tabs" role="group" aria-label={t("fieldChoose")}>
        {data.fields.map((f, i) => (
          <button key={f.field_id} type="button" className={`btn ${i === index ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={i === index} onClick={() => select(i)}>
            <span aria-hidden="true">{CROP_META[f.crop]?.icon}</span> {live ? t("fieldLabel", { id: f.field_id }) : CROP_META[f.crop]?.[lang === "en" ? "en" : "hi"] ?? f.crop}
          </button>
        ))}
      </div>
      <div className="fp-chart">
        <div><FieldNightChart field={field} asOf={asOf} /></div>
        <dl className="fp-facts">
          <div><dt>{t("fieldFactModels")}</dt><dd>{words(field.score_text)}</dd></div>
          <div><dt>{t("fieldFactLimit")}</dt><dd>{field.t_crit_c} °C
            {field.t_crit_is_placeholder && <span className="tag">{t("demoPlaceholder")}</span>}</dd></div>
          <div><dt>{t("fieldFactRun")}</dt><dd>{schedule(field.run)}</dd></div>
          {field.run && <div><dt>{t("fieldFactFuel")}</dt>
            <dd>{t("fieldFuel", { l: field.fuel_saved_l_estimate, n: field.naive_hours })}</dd></div>}
        </dl>
      </div>
      <div>
        <strong>{t("fieldBenefit", { amount: money(plan.total_benefit_inr) })}</strong>
        <p className="small muted">{simpler > 0 ? t("fieldBetter", { amount: money(simpler) }) : t("fieldSame")}</p>
      </div>
      <div className="small muted">
        <strong>{t("notesAndLimits")}</strong>
        {data.assumptions.map(a => <p key={a}>{words(a)}</p>)}
      </div>
    </div>
  );
}

// Read-only "what if" for one farm. `source` fetches it: { id, plan, compare, nights, choices, start }.
// `past` is the live farmer's own morning checks; the demo reads the ones kept in this browser.
export function WhatIf({ source, asOf, onReset, night, past }) {
  const { lang, t, names, words, live } = useLang();
  const haveId = useId();
  const [options, setOptions] = useState({});
  const [result, setResult] = useState({});
  const [retry, reload] = useState(0);
  const [compareOpen, setCompareOpen] = useState(false);
  const [multiNightOpen, setMultiNightOpen] = useState(false);

  useEffect(() => {
    if (!source) return;
    let current = true;
    setResult(prev => ({ data: prev.id === source.id ? prev.data : undefined, id: source.id }));
    source.plan(options).then(data => {
      if (current) setResult({ data, id: source.id });
    }).catch(error => { if (current) setResult({ error, id: source.id }); });
    return () => { current = false; };
  }, [source, options, retry]);

  const { data, error } = result;
  const notice = errorNotice(error);
  const set = (key, value) => setOptions(o => ({ ...o, [key]: value }));
  let body;
  if (error) {
    body = (
      <div role="alert" className="error-panel">
        <div className="error-text">{live ? words(error.message) : <><strong>{notice.title}</strong> {notice.hint} {notice.detail}</>}</div>
        {notice.action === "restart" && onReset
          ? <Button onClick={onReset}>Start a new run</Button>
          : <Button onClick={() => reload(retry + 1)}>{live && lang !== "en" ? "फिर कोशिश करें" : "Retry plan"}</Button>}
      </div>
    );
  } else if (!data) {
    body = <div role="status"><span className="small muted">{t("fieldLoading")}</span><Skeleton blocks={3} /></div>;
  } else if (!data.fields?.length) {
    body = <p role="status">{t("fieldNoReport", { time: formatTime12(asOf) })}</p>;
  } else {
    const { plan } = data;
    const { atRisk, protectedCount } = planSummary(data.fields, plan);
    const age = Math.round((Date.parse(data.as_of) - Date.parse(data.forecast_fetched_at)) / 60000);
    const changed = options.crewHours != null || options.pumpHours != null;
    body = (
      <>
        <section className="fp-hero">
          <h2>{atRisk ? t("fieldHeadline", { n: protectedCount, total: atRisk }) : t("fieldHeadlineNone")}</h2>
          <p className="fp-waiting" data-testid="which-field-waits">{waitingFieldLine(data.fields, plan, lang === "en" ? "en" : "hi", names)}</p>
          <p>{t("alertForecastFrom", { when: captureText(data.forecast_fetched_at, lang), age: ageText(age, lang) })}</p>
          {age > STALE_MINUTES && <p><strong>{t("alertForecastOld")}</strong></p>}
          <span className="tag">{t("simulatedData")}</span>
        </section>

        <div className="fp-cards">
          {data.fields.map(f => <FieldCard key={f.field_id} field={f} plan={plan} />)}
        </div>

        <FarmSuggestions farmId={data.farm_id} fields={data.fields}
          currentNight={night?.night ?? asOf?.slice(0, 10)} refreshKey={night?.observed_at ?? 0} saved={past} />

        <section className="card fp-haves" aria-labelledby={haveId}>
          <div>
            <h3 id={haveId}>{t("fieldHaveTitle")}</h3>
            <p className="small muted">{t("fieldHaveHint")}</p>
          </div>
          <Stepper kind="crew" icon="👥" plan={plan} onChange={v => set("crewHours", v)} />
          <Stepper kind="pump" icon="💧" plan={plan} onChange={v => set("pumpHours", v)} />
          {changed && <Button onClick={() => setOptions({ conservative: options.conservative })}>{t("fieldReset")}</Button>}
          <label className="play-safe-toggle">
            <input type="checkbox" checked={!!options.conservative} onChange={e => set("conservative", e.target.checked)} />
            <span><strong>{t("playSafe")}</strong> — {t("playSafeHint")}</span>
          </label>
          <p className="small muted">{t("fieldPlaceholders")}</p>
        </section>

        <Disclosure summary={lang === "en" ? "Compare strategies, costs and pump outages" : "योजनाओं, खर्च और पंप बंद होने की तुलना"} className="field-details"
          onToggle={e => setCompareOpen(e.currentTarget.open)}>
          {compareOpen && <FarmCompare load={source.compare} crewHours={options.crewHours} pumpHours={options.pumpHours}
            fieldCount={data.fields.length} />}
        </Disclosure>
        <Disclosure summary={lang === "en" ? "Farm layout" : "खेतों का नक्शा"} className="field-details"><FarmMap fields={data.fields} plan={plan} /></Disclosure>
        <Disclosure summary={lang === "en" ? "Compare multiple nights" : "कई रातों की तुलना"} className="field-details"
          onToggle={e => setMultiNightOpen(e.currentTarget.open)}>
          {multiNightOpen && <MultiNightPlan load={source.nights} choices={source.choices} start={source.start} crewHours={options.crewHours} pumpHours={options.pumpHours}
            conservative={!!options.conservative} />}
        </Disclosure>
        <Disclosure summary={t("fieldDetails")} className="field-details"><Numbers data={data} asOf={asOf} /></Disclosure>
        <p className="small muted">{t("alertAdvisory")} {t("fieldForecastEnds")}</p>
      </>
    );
  }
  return <div className="stack">{body}</div>;
}

export default function FieldPlanScreen({ runId, asOf, onReset, night, onSaved, loading, offlineStatus }) {
  const { lang } = useLang();
  const source = useMemo(() => runId && {
    id: runId, choices: NIGHT_CHOICES, start: DEFAULT_NIGHTS,
    plan: options => fetchFieldPlan(runId, { asOf, ...options }),
    compare: options => fetchFieldComparison(runId, { asOf, ...options }),
    nights: options => fetchMultiNight(runId, options),
  }, [runId, asOf]);
  const body = <WhatIf source={source} asOf={asOf} onReset={onReset} night={night} />;
  const opened = night?.alert?.opened_at;
  return <div className="stack" data-story-focus="fields">
    <NightScene runId={runId} asOf={asOf} night={night} />
    {runId && <PlantCheck runId={runId} />}
    {opened && <FarmSchedule offlineStatus={offlineStatus} key={night.now + "/" + night.revision} night={night} runId={runId}
      onSaved={onSaved} locked={loading || night.read_only || Date.parse(asOf) !== Date.parse(night.now)} />}
    {opened ? <details className="card"><summary>{lang === "en" ? "Explore a separate what-if scenario" : "अलग स्थिति आज़माएँ"}</summary>
      {body}</details> : body}
  </div>;
}

// The farmer's Tonight and My field tabs, in the demo's order: the alert first, then "See what to do" opens My field
// (night drawing, what you have, jobs, what-if). My field is there only once an alert is opened or a plan is saved. On a night without frost it stays a short all-clear. It uses the demo's own screens (alert, night drawing, plant helper, three steps,
// morning check, what-if) with this farm's forecast, fields and saved work. Nothing here comes from the replay.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { LanguageProvider } from "../langContext.jsx";
import { LiveNight } from "../NightScene.jsx";
import AlertScreen from "../screens/AlertScreen.jsx";
import { WhatIf } from "../screens/FieldPlanScreen.jsx";
import FarmSchedule from "../screens/FarmSchedule.jsx";
import PlantCheck from "../screens/PlantCheck.jsx";
import { Button, EmptyState } from "../ui/index.jsx";
import { Notice, useAction, useLive, useResource } from "./context.jsx";
import { dayBefore, limitsAfterOutage, limitsFrom, morningNight, namesOf, practiceMorning, sameForecast, tonightNight } from "./farmNight.js";
import { Compare, FieldHours, FieldTable, History, useFarmWork } from "./FarmWork.jsx";
import { errorText, serverText } from "./hindi.js";
import { live, time12 } from "./liveApi.js";
import LiveListen from "./LiveListen.jsx";

const plantHelper = {
  status: () => live("/plant-check"),
  ask: body => live("/plant-check", { method: "POST", body }),
};

function spokenPlan(farm, data, tasks, changed, say) {
  if (data.status === "no_forecast") return say("No forecast for tonight yet.", "आज रात का पूर्वानुमान अभी नहीं है।");
  if (data.status === "no_fields") return say("Add your fields first.", "पहले अपने खेत जोड़ें।");
  const alert = data.alert?.status === "active" ? data.alert : null;
  const lines = [farm.name, say(`Night of ${data.night}`, `${data.night} की रात`)];
  if (data.simulated) lines.push(say("Practice forecast. No real warning.", "यह अभ्यास है। असली चेतावनी नहीं है।"));
  if (data.stale) lines.push(say("Old forecast, treat with care.", "पुराना पूर्वानुमान, सावधानी रखें।"));
  lines.push(alert
    ? say(`Frost risk from about ${time12(alert.first_frost)} on ${alert.fields.join(", ")}.`,
      `लगभग ${time12(alert.first_frost)} से ${alert.fields.join(", ")} पर पाले का खतरा है।`)
    : say("No frost expected tonight in this forecast.", "इस पूर्वानुमान में आज रात पाला नहीं है।"));
  for (const t of changed ? [] : tasks) {
    lines.push(t.action === "irrigate"
      ? say(`${t.name}. Run the pump from ${time12(t.start)} to ${time12(t.stop)}.`, `${t.name}। ${time12(t.start)} से ${time12(t.stop)} तक पंप चलाएँ।`)
      : say(`${t.name}. Finish covering the crop by ${time12(t.by)}.`, `${t.name}। ${time12(t.by)} तक फसल ढकें।`));
  }
  if (changed) lines.push(say("Your saved plan is out of date. See the new advice.", "सहेजी योजना पुरानी है। नई सलाह देखें।"));
  return lines.join("\n");
}

// Gives the demo's screens this farm's field names and says plainly where the weather came from.
function AsLive({ names, simulated, source, children }) {
  const { lang, setLang, say } = useLive();
  const value = useMemo(() => ({ lang, setLang, farm: {
    names, real: !simulated, Listen: LiveListen, words: text => serverText(text, lang),
    labels: {
      simulatedData: !simulated ? say("Open-Meteo forecast", "Open-Meteo पूर्वानुमान")
        : source?.startsWith("Practice") ? say("Practice weather · simulated", "अभ्यास मौसम · नकली") : say("Test forecast", "परीक्षण पूर्वानुमान"),
      demoPlaceholder: say("Limit: placeholder, not reviewed", "सीमा: अस्थायी, जाँची नहीं गई"),
      fieldPlaceholders: say("Hours, costs and benefits are placeholder estimates.", "घंटे, खर्च और फ़ायदे अस्थायी अनुमान हैं।"),
    },
  } }), [lang, setLang, say, JSON.stringify(names), simulated, source]);
  return <LanguageProvider value={value}>{children}</LanguageProvider>;
}

// The server's clock, moved on by this page's own timer, so "time left" stays right while the page is open.
function useNow(asOf) {
  const from = useMemo(() => ({ at: asOf ? Date.parse(asOf) : Date.now(), seen: performance.now() }), [asOf]);
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick(n => n + 1), 30000); return () => clearInterval(id); }, []);
  return new Date(from.at + performance.now() - from.seen).toISOString();
}

// Both tabs use one mounted farm, so queued work is not lost when the farmer moves between them.
export default function LiveFarm({ farm, crops, village, reloadFarms, page }) {
  const { say, lang, user, go, planFarm, reportPlan } = useLive();
  const path = `/farms/${farm.farm_id}`;
  const tonight = useResource(`${path}/tonight`);
  const work = useResource(`${path}/work`);
  const act = useAction();
  const { data } = tonight;
  const { records, pending, busy, error, notice, send, post } = useFarmWork(farm, work.data?.records);
  const now = useNow(data?.as_of);
  const [proposal, setProposal] = useState(null);
  const [skip, setSkip] = useState(null);  // practice only: look at the morning check now
  const top = useRef(null);

  const current = data?.status === "ok" ? records?.find(r => r.night === data.night && r.simulated === data.simulated) : null;
  const last = data && records?.find(r => r.night === dayBefore(data.night));
  const changed = !!current && (!sameForecast(current, data) || current.farm_revision !== farm.revision);
  const open = current?.tasks.some(t => !t.done_at) || current?.tasks.length === 0;

  // What the same help would do with the newest forecast, to compare with the saved plan.
  useEffect(() => {
    setProposal(null);
    if (!changed || !open || data.stale) return;
    let alive = true;
    live(`${path}/work/preview`, { method: "POST", body: { limits: current.limits } })
      .then(p => alive && setProposal(p.plans[current.strategy] ?? p.plans.recommended), () => {});
    return () => { alive = false; };
  }, [changed, open, data?.forecast_fetched_at, current?.key, current?.revision, farm.revision]);

  const source = useMemo(() => {
    const get = (view, o) => live(`${path}/what-if/${view}?` + new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== "")));
    const hours = o => ({ crew_hours: o.crewHours, pump_hours: o.pumpHours });
    const nights = data ? [0, 1, 2, 3].reduce(list => [...list, list.length ? dayBefore(list.at(-1)) : data.night], []) : [];
    return { id: farm.farm_id, start: nights.slice(0, 2).sort(),
      choices: nights.map((id, i) => ({ id, labelEn: i ? id : `${id} · tonight`, labelHi: i ? id : `${id} · आज रात` })),
      plan: o => get("plan", { ...hours(o), conservative: o.conservative || null }),
      compare: o => get("compare", { ...hours(o), target: o.target, pump_down: o.pumpDown }),
      nights: o => get("nights", { ...hours(o), conservative: o.conservative || null, nights: o.nights.join(",") }) };
  }, [path, farm.revision, data?.night, data?.forecast_fetched_at]);
  const past = useMemo(() => (records ?? []).filter(r => r.observed_at).map(r => ({
    farm_id: farm.farm_id, night: r.night, observed_at: r.observed_at, simulated: r.simulated, observations: r.observations })), [records]);

  // Moving between the two pages starts at the top, for eyes and for screen readers.
  useEffect(() => {
    if (page !== "plan" || planFarm !== farm.farm_id || !data) return;
    top.current?.focus({ preventScroll: true });
    // With several farms, go down to the one whose alert was tapped.
    if (top.current?.getBoundingClientRect().top > window.innerHeight / 2) top.current.scrollIntoView({ block: "start" });
  }, [page, planFarm, !data]);
  const ready = data && records ? data.status === "ok" && !!(data.alert?.status === "active" && data.alert.opened_at || current) : null;
  useEffect(() => { if (ready != null) reportPlan(farm.farm_id, ready); }, [ready, farm.farm_id, reportPlan]);

  const again = () => { reloadFarms(); tonight.reload(); work.reload(); };
  if (page === "plan" && ready === false) return null;
  if (!data) return <section className="card"><h2>{farm.name}</h2>
    {tonight.error ? <Notice error={tonight.error} /> : <p aria-busy="true">{say("Checking…", "जाँच हो रही है…")}</p>}</section>;

  async function savePlan(limits, strategy) {
    for (let tries = 2; ; tries--) {
      const preview = await live(`${path}/work/preview`, { method: "POST", body: { limits } });
      try {
        return await send("save", { preview: preview.preview, limits, strategy: preview.plans[strategy] ? strategy : "recommended" });
      } catch (e) { if (tries < 2 || e.code !== "STALE_PREVIEW") throw e; }
    }
  }
  // The demo's steps, saved through this farm's own work routes.
  const writer = record => async stepList => {
    const [name, values] = stepList.at(-1), ref = record && { key: record.key, revision: record.revision };
    try {
      if (name === "done") return await send("complete", { ...ref, field_id: values.field_id });
      if (name === "observations") return await send("observe", { ...ref, observations: values.observations });
      if (name === "outage") return await savePlan(limitsAfterOutage(data.night, record, values), record.strategy);
      const limits = stepList[0][0] === "resources" ? limitsFrom(data.night, stepList[0][1], record) : record.limits;
      const same = stepList[0][0] !== "resources" && values.conservative === (record.strategy === "conservative");
      return await savePlan(limits, values.conservative ? "conservative" : same ? record.strategy : "recommended");
    } catch (e) {
      e.plain = errorText(e, lang);
      throw e;
    }
  };

  const ok = data.status === "ok";
  const night = ok ? tonightNight({ farm, data, record: current, proposal, now, queued: pending?.key === current?.key ? pending?.field_ids : null }) : null;
  const names = namesOf(farm, current);
  const practice = !!night && data.simulated && !!current?.simulated, early = practice && (skip ?? !!current.observed_at);
  const frost = !!night?.alert, plan = page === "plan" && !!night;
  const jobs = current ? current.tasks.filter(t => !t.done_at) : data.tasks ?? [];
  const spoken = spokenPlan(farm, data, jobs, changed, say);
  if (night?.alert) night.alert.spoken_en = night.alert.spoken_hi = spoken;
  const person = { name: user.name, place: village && [village.name, village.district].filter(Boolean).join(", ") };

  const morning = last && <div key="morning">
    <AsLive names={namesOf(farm, last)} simulated={last.simulated} source={last.source}>
      <FarmSchedule key={`${last.key}/${last.revision}`} night={morningNight({ farm, record: last, now, queued: pending?.key === last.key ? pending.field_ids : null })}
        runId={`live/${last.key}`} person={person} write={writer(last)} onSaved={() => {}} locked={busy} />
    </AsLive></div>;

  return <section className="live-farm" id={`tonight-${farm.farm_id}`} aria-label={farm.name}>
    <header className="live-farm-head">
      <div><p className="eyebrow">{say(`Night of ${data.night}`, `${data.night} की रात`)}</p><h2 ref={top} tabIndex={-1}>{farm.name}</h2></div>
      <Button onClick={again}>{say("Check again", "फिर जाँचें")}</Button>
    </header>
    {data.simulated && ok && <p className="live-warn">{data.forecast_source?.startsWith("Practice")
      ? say("Practice weather: a simulated cold night for training. Not a real warning.", "अभ्यास मौसम: प्रशिक्षण के लिए नकली ठंडी रात। यह असली चेतावनी नहीं है।")
      : say(`Test forecast (${data.forecast_source}). Not real weather.`, `परीक्षण पूर्वानुमान (${data.forecast_source})। असली मौसम नहीं।`)}</p>}
    {data.status === "no_fields" && <EmptyState title={say("Add your fields first", "पहले अपने खेत जोड़ें")} />}
    {!plan && !frost && morning}
    {data.status === "no_forecast" && <EmptyState title={say("No forecast for tonight yet", "आज रात का पूर्वानुमान अभी नहीं")}>
      {say("Forecasts are fetched every hour from 3 PM. Your coordinator can fetch one now.",
        "पूर्वानुमान दोपहर 3 बजे से हर घंटे आता है। आपके समन्वयक अभी ला सकते हैं।")}</EmptyState>}
    {(data.status === "no_forecast" || data.stale) && <Button busy={act.busy} onClick={() => act.run(async () => {
      await live(`${path}/forecast`, { method: "POST", body: {} });
      tonight.reload();
    })}>{say("Fetch tonight’s weather", "आज रात का मौसम लाएँ")}</Button>}
    {!plan && !frost && <LiveListen text={spoken} />}
    <Notice error={act.error || work.error} />

    <AsLive names={names} simulated={data.simulated} source={data.forecast_source}>
      {night && !plan && <div data-testid={frost ? "live-alert" : "live-clear"}><AlertScreen night={night} busy={act.busy}
        onOpen={() => act.run(async () => { await live(`${path}/alert/opened`, { method: "PUT", body: {} }); tonight.reload(); })}
        onNext={() => go("plan", farm.farm_id)} /></div>}
      {current && !frost && !plan && <Button onClick={() => go("plan", farm.farm_id)}>{say("See my saved plan", "मेरी सहेजी योजना देखें")}</Button>}
      {plan && <LiveNight data={data} lang={lang} heading="h2" completed={night.completed} tasks={current && night.tasks} />}
      {plan && <PlantCheck helper={plantHelper} />}
      {pending && <div className="live-warn" role="status">
        <p>{say("Work queued. Stay on this screen until connected. Leaving discards unsynced changes.",
          "काम भेजना बाकी है। नेटवर्क आने तक इसी स्क्रीन पर रहें। बाहर जाने पर बदलाव खो जाएँगे।")}</p>
        <Button disabled={busy} onClick={() => post("complete", pending)}>{say("Retry sync", "फिर भेजें")}</Button>
      </div>}
      {plan && records && <div className="live-steps">
        {practice && <div className="live-warn live-skip">
          <p>{early ? say("Practice: this shows the next morning. The night is not really over.", "अभ्यास: यह अगली सुबह दिखाता है। रात अभी सच में खत्म नहीं हुई है।")
            : say("Practice: you can try the morning check without waiting for 6 AM.", "अभ्यास: सुबह 6 बजे का इंतज़ार किए बिना सुबह की जाँच आज़माएँ।")}</p>
          <Button disabled={busy} onClick={() => setSkip(!early)}>{early ? say("Back to tonight", "आज रात पर लौटें") : say("Skip to morning", "सुबह पर जाएँ")}</Button>
        </div>}
        <FarmSchedule key={[current?.key, current?.revision, early, data.forecast_fetched_at, farm.revision].join("/")}
          night={early ? practiceMorning({ farm, record: current, data, queued: night.queued }) : night}
          runId={`live/${farm.farm_id}/${data.night}`} person={person} write={writer(current)} onSaved={() => {}} locked={busy || (!current && data.stale)} /></div>}
      {!plan && frost && morning}
      {plan && <LazyDetails className="card" summary={say("Explore a separate what-if scenario", "अलग स्थिति आज़माएँ")}>
        <WhatIf source={source} asOf={now} night={night} past={past} /></LazyDetails>}
    </AsLive>

    {plan && <details className="card">
      <summary>{say("More: temperatures, plan comparison and past nights", "और: तापमान, योजनाओं की तुलना और पिछली रातें")}</summary>
      <div className="work-panel">
        <FieldTable data={data} />
        <FieldHours data={data} crops={crops} />
        {!pending && !data.stale && records && <Compare key={current?.revision || 0} current={current} farm={farm} post={post} busy={busy}
          save={body => post("save", body)} />}
        {records && <History rows={records.filter(r => r.key !== current?.key)} pending={pending} farm={farm} data={data} busy={busy} post={post} />}
        {notice && <p role="status">{notice}</p>}
        <Notice error={error} />
        <details className="small work-box"><summary>{say("How this is worked out", "यह कैसे निकाला गया")}</summary>
          <ul>{data.assumptions.map(a => <li key={a}>{serverText(a, lang)}</li>)}</ul></details>
      </div>
    </details>}
    {!plan && !frost && records?.some(r => r.key !== current?.key) && <details className="card"><summary>{say("Past nights", "पिछली रातें")}</summary>
      <div className="work-panel"><History rows={records.filter(r => r.key !== current?.key)} pending={pending} farm={farm} data={data} busy={busy} post={post} />
        {notice && <p role="status">{notice}</p>}<Notice error={error} /></div></details>}
  </section>;
}

// Loads its content the first time it is opened.
function LazyDetails({ summary, className, children }) {
  const [seen, show] = useState(false);
  return <details className={className} onToggle={e => e.currentTarget.open && show(true)}><summary>{summary}</summary>{seen && children}</details>;
}

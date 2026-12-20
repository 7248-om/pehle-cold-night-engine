// Tonight's work: one step at a time (what you have → do the work → morning check).
// Every number is still here, inside one closed "Numbers and details" section.
import React, { useEffect, useRef, useState } from "react";
import { writeFarmStep } from "../apiClient.js";
import { FARM } from "../replayConfig.js";
import { useLang } from "../langContext.jsx";
import { CROP_META, formatTime12 } from "../copy.js";
import { money } from "../fieldPlan.js";
import { formatPumpWindows, planChange, skippedExplanationText } from "../farmCompare.js";
import { saveFarmObservation } from "../farmSuggestions.js";
import ClaimRecord from "./ClaimRecord.jsx";
import FarmReport from "./FarmReport.jsx";
import ImpactDashboard from "./ImpactDashboard.jsx";
import MorningCheck from "./MorningCheck.jsx";
import TonightPlan, { Job } from "./TonightPlan.jsx";
import TonightSetup from "./TonightSetup.jsx";
import "./farmSchedule.css";
import "./tonight.css";

// This component remounts after every save, so the next one needs to know where to put the farmer.
let arrivedFrom = null;

const siteOf = url => { try { return new URL(url).hostname; } catch { return ""; } };

function Details({ night, offlineStatus }) {
  const { lang, t, live } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const limits = night.resources, change = night.tasks && night.proposal ? planChange(night, night.proposal) : null;
  return <details className="tw-details">
    <summary>{say("Numbers and details", "आँकड़े और विवरण")}</summary>
    <div className="stack">
      {limits && <p data-testid="resource-summary">{say("Work available", "उपलब्ध काम")}: {limits.crew_minutes / 60} h · {say("Pump", "पंप")}: {limits.pump_minutes / 60} h · {formatPumpWindows(limits.pump, lang)}</p>}
      {night.tasks && <>
        <p>{say("Plan made with the forecast of", "योजना इस समय के अनुमान से बनी:")} {formatTime12(night.forecast_fetched_at)} IST · {night.conservative ? t("playSafe") : say("Standard", "सामान्य")}</p>
        <p>{say("Estimated benefit before diesel (illustrative)", "डीज़ल से पहले अनुमानित लाभ")}: {money(night.benefit)} · {say("compared with a simpler way of choosing", "सरल तरीके से चुनने पर")}: {money(night.greedy)}</p>
        {change && <p>{say("New plan", "नई योजना")}: {money(night.proposal.benefit)} · {say("Work hours", "काम के घंटे")} {change.crew[0]} → {change.crew[1]} · {say("Pump hours", "पंप घंटे")} {change.pump[0]} → {change.pump[1]}</p>}
        {night.skipped.filter(s => s.text_en || s.text_hi).map(s => <p key={s.field_id}>{skippedExplanationText(s, lang === "en" ? "en" : "hi")}</p>)}
        <p className="small">{t("fieldPlaceholders")}</p>
        {offlineStatus && !night.read_only && <p role="status" data-offline={offlineStatus}>{{
          loading: say("Preparing offline access…", "ऑफ़लाइन पहुँच तैयार हो रही है…"),
          ready: say("Ready offline in this tab · schedule and audio", "इस टैब में योजना और आवाज़ ऑफ़लाइन तैयार हैं"),
          text: say("Ready offline in this tab · text only", "इस टैब में केवल लिखित योजना ऑफ़लाइन उपलब्ध है"),
          failed: say("Offline copy unavailable. Stay connected.", "ऑफ़लाइन प्रति उपलब्ध नहीं है। जुड़े रहें।"),
        }[offlineStatus]}</p>}
      </>}
      <h3>{say("Where the danger levels come from", "खतरे की सीमा कहाँ से आई")}</h3>
      <p>{say("The model counts show agreement, not measured odds. Local calibration is pending.", "मॉडलों की सहमति दिखाई गई है। स्थानीय जाँच बाकी है।")}</p>
      {night.fields.map(f => <div key={f.field_id}>
        <b>{CROP_META[f.crop]?.[lang === "en" ? "en" : "hi"]}{live && " · " + t("fieldLabel", { id: f.field_id })} · {f.threshold_c} °C · {f.exposure} h</b>
        <p>{f.models_met}/{f.model_count} {say("models reached this level", "मॉडल इस सीमा तक पहुँचे")}. {f.threshold_is_placeholder
          ? live ? say("This limit is a placeholder, not yet reviewed.", "यह सीमा अस्थायी है, अभी जाँची नहीं गई।")
            : say("Demo cutoff only. The paper gives crop context.", "सीमा केवल उदाहरण है। शोध में फसल का संदर्भ है।")
          : live ? say("This limit comes from the cited source.", "यह सीमा बताए गए स्रोत से है।")
            : say("Reference adapted for this simulation.", "संदर्भ को इस अभ्यास के लिए अपनाया गया।")}{" "}
          {siteOf(f.source) ? <a href={f.source} target="_blank" rel="noreferrer">{say("Read source", "स्रोत देखें")}{(!live || lang === "en") && " · " + siteOf(f.source)}</a>
            : f.source}</p>
      </div>)}
      <ImpactDashboard night={night} />
    </div>
  </details>;
}

// `write` saves the steps in live mode; `person` is who the claim document is for. The demo passes neither.
export default function FarmSchedule({ night, runId, onSaved, locked, offlineStatus, write, person }) {
  const { lang, t, live } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [editing, edit] = useState(false);
  const active = useRef(true), section = useRef(null), title = useRef(null);
  const revision = useRef(night.revision);
  useEffect(() => {
    active.current = true;
    if (arrivedFrom) {
      title.current?.focus({ preventScroll: true });
      if (arrivedFrom === "plan") section.current?.scrollIntoView({ block: "start" });
      arrivedFrom = null;
    }
    return () => { active.current = false; };
  }, []);

  const closed = night.closed ?? night.now.slice(11, 16) === "08:00";
  const planned = !!night.tasks;
  const total = night.tasks?.length ?? 0, done = Object.keys(night.completed ?? {}).length;
  const disabled = locked || busy;
  const setup = !closed && !night.read_only && (!planned || editing);
  const step = closed ? 3 : setup ? 1 : planned ? 2 : 1;

  // Runs the steps in order. A retry continues from the last revision the server accepted.
  async function save(...steps) {
    setBusy(true); setError("");
    try {
      let result;
      if (write) {
        result = await write(steps);
        if (active.current && result) { arrivedFrom = steps.at(-1)[0] === "outage" ? "plan" : steps.at(-1)[0]; onSaved(result); }
        return;
      }
      for (const [name, values] of steps) {
        result = await writeFarmStep(runId, FARM, name, { revision: revision.current, ...values });
        revision.current = result.revision;
        if (name === "observations") {
          try {
            saveFarmObservation(globalThis.localStorage, { farm_id: result.farm_id ?? night.farm_id, night: result.night ?? night.night,
              observed_at: result.observed_at ?? new Date().toISOString(), simulated: true, observations: values.observations });
          } catch { /* The local suggestion cache is optional. */ }
        }
      }
      if (active.current) { arrivedFrom = steps.at(-1)[0] === "outage" ? "plan" : steps.at(-1)[0]; onSaved(result); }
    } catch (e) {
      if (active.current) setError(e.plain ? e.plain : e.status === 409
        ? say("The night changed. Refresh to continue.", "जानकारी बदली है। पेज फिर से खोलें।")
        : say(`That did not save. ${e.message}`, "यह सहेजा नहीं गया। जानकारी जाँचकर फिर कोशिश करें।"));
    } finally { if (active.current) setBusy(false); }
  }

  const steps = [say("What you have", "आपके पास क्या है"), say("Do the work", "काम करें"), say("Morning check", "सुबह देखें")];
  const heading = closed && night.late ? say("Check last night’s fields", "पिछली रात के खेत देखें") : closed ? say("Good morning. Check your fields", "सुप्रभात। अपने खेत देखें")
    : setup ? say("What do you have tonight?", "आज रात आपके पास क्या है?") : say("Tonight’s work", "आज रात का काम");
  const lead = closed ? live ? say(`Night of ${night.night}`, `${night.night} की रात`) : null
    : setup ? say("Tell us, and we will make your plan.", "हमें बताएँ, हम आपकी योजना बनाएँगे।")
      : planned && total > 0 ? say(`${done} of ${total} done`, `${total} में से ${done} काम पूरे`) : null;

  return <section ref={section} className="card farm-work" aria-busy={busy} data-step={step}>
    <ol className="tw-steps" aria-label={say("Steps", "चरण")}>{steps.map((label, i) =>
      <li key={label} data-done={i + 1 < step || undefined} aria-current={i + 1 === step ? "step" : undefined}><span>{i + 1 < step ? "✓" : i + 1}</span>{label}</li>)}</ol>
    <header>
      <h2 ref={title} tabIndex={-1}>{heading}</h2>
      {lead && <p>{lead}</p>}
      <div><span className="tag">{t("simulatedData")} · {say("forecast of", "अनुमान")} {formatTime12(night.forecast.fetched_at)} IST</span></div>
    </header>
    {night.read_only && <p className="tw-note">{say("You are looking at an earlier time. Nothing can be changed here.", "आप पहले का समय देख रहे हैं। यहाँ कुछ बदला नहीं जा सकता।")}</p>}
    {error && <p role="alert" className="tw-error">{error}</p>}

    {setup && <TonightSetup night={night} disabled={disabled} busy={busy} onError={setError}
      onCancel={planned ? () => { setError(""); edit(false); } : null}
      onSave={(resources, conservative) => save(["resources", resources], ["plan", { conservative }])} />}
    {!closed && !setup && (planned ? <TonightPlan night={night} disabled={disabled}
      onDone={id => save(["done", { field_id: id }])} onReplan={conservative => save(["plan", { conservative }])}
      onOutage={times => save(["outage", times])} onEdit={done ? null : () => edit(true)} />
      : <p>{say("No plan was made yet.", "अभी कोई योजना नहीं बनी थी।")}</p>)}

    {closed && <>
      {total > 0 && <div className="tw-jobs" role="group" aria-label={say("Last night’s work", "कल रात का काम")}>
        <h3>{say("Last night’s work", "कल रात का काम")} · {say(`${done} of ${total} done`, `${total} में से ${done} पूरे`)}</h3>
        {night.tasks.map(task => <Job key={task.field_id} task={task} night={night} disabled={disabled} onDone={id => save(["done", { field_id: id }])} />)}
      </div>}
      <MorningCheck night={night} disabled={disabled} onSave={observations => save(["observations", { observations }])} />
      {night.observed_at && <ClaimRecord night={night} runId={runId} person={person} />}
    </>}

    <footer>
      <Details night={night} offlineStatus={offlineStatus} />
      {(planned || closed) && <FarmReport night={night} />}
      <p className="small">{t("alertAdvisory")} {t("fieldForecastEnds")}</p>
    </footer>
  </section>;
}

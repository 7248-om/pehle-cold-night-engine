import HindiAudio from "../HindiAudio.jsx";
import React, { useEffect, useRef, useState } from "react";
import { writeFarmStep } from "../apiClient.js";
import { FARM } from "../replayConfig.js";
import { useLang } from "../langContext.jsx";
import { Button } from "../ui/index.jsx";
import { CROP_META, formatTime12 } from "../copy.js";
import { money } from "../fieldPlan.js";
import {
  formatPumpWindows,
  OUTAGES,
  outageTimes,
  planChange,
  pumpHoursTotal,
  resolvePumpWindows,
  skippedExplanationText,
} from "../farmCompare.js";
import { saveFarmObservation } from "../farmSuggestions.js";
import ClaimRecord from "./ClaimRecord.jsx";
import FarmReport from "./FarmReport.jsx";
import ImpactDashboard from "./ImpactDashboard.jsx";
import "./farmSchedule.css";

function instant(night, clock) {
  const date = new Date(night + "T00:00:00Z");
  if (Number(clock.slice(0, 2)) < 12) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10) + "T" + clock + ":00+05:30";
}

export default function FarmSchedule({ night, runId, onSaved, locked, offlineStatus }) {
  const { lang, t } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const limits = night.resources;
  const [editing, edit] = useState(!limits);
  const [safe, setSafe] = useState(!!night.conservative);
  const recorded = Object.keys(night.completed ?? {}).length;
  const existingPump = limits?.pump ?? [];
  const hasSplitWindows = existingPump.length > 1;
  const pumpWindow = existingPump[0];
  const [pumpEnabled, setPumpEnabled] = useState(!limits || existingPump.length > 0);
  const [replaceSplit, setReplaceSplit] = useState(false);
  const closed = night.now.slice(11, 16) === "08:00";
  const disabled = locked || busy;

  async function save(step, values) {
    setBusy(true);
    setError("");
    try {
      const result = await writeFarmStep(runId, FARM, step, { revision: night.revision, ...values });
      if (step === "observations" && values.observations) {
        try {
          saveFarmObservation(globalThis.localStorage, {
            farm_id: result?.farm_id ?? night.farm_id,
            night: result?.night ?? night.night,
            observed_at: result?.observed_at ?? new Date().toISOString(),
            simulated: true,
            observations: values.observations,
          });
        } catch {
          // Local suggestion cache is optional.
        }
      }
      if (active.current) onSaved(result);
    } catch (e) {
      if (active.current) setError(e.status === 409
        ? say("The night changed. Refresh to continue.", "जानकारी बदली है। पेज फिर से खोलें।")
        : say(e.message, "जानकारी और पंप का समय जाँचकर फिर प्रयास करें।"));
    } finally {
      if (active.current) setBusy(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    const v = Object.fromEntries(new FormData(event.currentTarget));
    if (+v.people * +v.hours > 24) {
      setError(say("Use up to 24 total work hours.", "कुल काम के घंटे 24 तक रखें।"));
      return;
    }
    const pump = resolvePumpWindows({
      existingWindows: existingPump,
      pumpEnabled,
      replaceSplit,
      fromIso: v.from ? instant(night.night, v.from) : null,
      toIso: v.to ? instant(night.night, v.to) : null,
    });
    save("resources", { people: +v.people, hours_each: +v.hours, pump,
      cloth_fields: v.cloth === "" ? null : +v.cloth, diesel_l: v.fuel === "" ? null : +v.fuel });
  }

  return <section className="card stack farm-work" aria-busy={busy}>
    <span className="tag">{t("simulatedData")} · {formatTime12(night.forecast.fetched_at)} IST</span>
    <h2>{closed ? say("Morning review", "सुबह की समीक्षा") : say("Tonight’s work", "आज रात का काम")}</h2>
    {night.read_only && <p>{say("Earlier view · read only", "पुरानी जानकारी · केवल देखें")}</p>}
    {error && <p role="alert">{error}</p>}
    {editing && !closed ? <form onSubmit={submit}>
      <fieldset disabled={disabled}>
        <legend>{say("What do you have tonight?", "आज रात क्या उपलब्ध है?")}</legend>
        <div className="farm-inputs">
          <label>{say("People", "लोग")}<input required name="people" type="number" min="0" max="24" defaultValue={limits?.people ?? 3}/></label>
          <label>{say("Hours each", "प्रति व्यक्ति घंटे")}<input required name="hours" type="number" min="0" max="10" defaultValue={limits?.hours_each ?? 2}/></label>
          <label>{say("Covers (fields)", "ढकने के लिए खेत")}<input name="cloth" type="number" min="0" max="3" defaultValue={limits?.cloth_fields ?? ""}/></label>
          <label>{say("Diesel (L)", "डीज़ल (लीटर)")}<input name="fuel" type="number" min="0" max="1000" defaultValue={limits?.diesel_l ?? ""}/></label>
        </div>
        <p>{say("Leave covers or diesel blank for no limit. Zero means none.", "सीमा न हो तो खाली छोड़ें। शून्य मतलब उपलब्ध नहीं।")}</p>
        <label><input name="pump" type="checkbox" checked={pumpEnabled} onChange={e => {
          setPumpEnabled(e.target.checked);
          if (!e.target.checked) setReplaceSplit(false);
        }}/> {say("One pump available · 9 PM to 7 AM IST", "एक पंप उपलब्ध · रात 9 से सुबह 7 बजे")}</label>
        {hasSplitWindows && pumpEnabled && <div className="stack" data-testid="split-pump-windows">
          <p className="small"><strong>{say("Saved pump windows kept:", "सहेजे गए पंप के समय:")}</strong>{" "}
            {formatPumpWindows(existingPump, lang)} ({pumpHoursTotal(existingPump)} h {say("total", "कुल")})</p>
          <p className="small muted">{say(
            "Saving unrelated changes (people, hours, covers, diesel) keeps all saved pump windows unchanged.",
            "लोग, घंटे, ढकने या डीज़ल बदलने पर पंप के सभी सहेजे गए समय बने रहेंगे।"
          )}</p>
          <label><input type="checkbox" name="replace_split" checked={replaceSplit}
            onChange={e => setReplaceSplit(e.target.checked)} data-testid="replace-split-windows"/>{" "}
            {say("Replace all saved windows with one new window", "सभी सहेजे गए समय को एक नए समय से बदलें")}</label>
        </div>}
        {pumpEnabled && (!hasSplitWindows || replaceSplit) && <div className="farm-inputs">
          <label>{say("Available from", "कब से")}<input name="from" type="time" required defaultValue={pumpWindow?.from.slice(11,16) ?? "01:00"}/></label>
          <label>{say("Until", "कब तक")}<input name="to" type="time" required defaultValue={pumpWindow?.to.slice(11,16) ?? "07:00"}/></label>
        </div>}
        <Button type="submit" variant="primary">{say("Save resources", "संसाधन सहेजें")}</Button>
        {limits && <Button onClick={() => { setReplaceSplit(false); setPumpEnabled(existingPump.length > 0); edit(false); }}>{say("Cancel", "रद्द करें")}</Button>}
      </fieldset>
    </form> : limits ? <>
      <p data-testid="resource-summary">{say("Work", "काम")} · {limits.crew_minutes / 60} h · {say("Pump", "पंप")} · {limits.pump_minutes / 60} h ({limits.pump_minutes} min) · {formatPumpWindows(existingPump, lang)}</p>
      {night.outdated && <strong role="status">{say("Forecast changed. Review the old schedule before acting.", "पूर्वानुमान बदल गया है। पुरानी योजना की जाँच करें।")}</strong>}
      {night.proposal && safe === night.conservative && <section className="farm-comparison">
        <h3>{say("If you replan now", "अभी योजना बदलने पर")}</h3>
        <p>{say("Saved → proposed", "पुरानी → नई")}</p>
        {[...new Set([...night.tasks, ...night.proposal.tasks].map(task => task.field_id))].map(id => {
          const before = night.tasks.find(task => task.field_id === id) ?? null;
          const after = night.proposal.tasks.find(task => task.field_id === id) ?? null;
          const describe = task => task
            ? t("fieldDo_" + task.action) + " · " + formatTime12(task.by) + (task.stop ? " – " + formatTime12(task.stop) : "")
            : say("No action", "कोई काम नहीं");
          const deadlineMoved = before && after && (before.by !== after.by || before.stop !== after.stop);
          const badge = !before && after
            ? { key: "added", label: say("Added task", "नया काम") }
            : before && !after
              ? { key: "removed", label: say("Removed", "हटाया गया") }
              : before && after && before.action !== after.action
                ? { key: "changed", label: say("Action changed", "काम बदला") }
                : deadlineMoved
                  ? { key: "deadline", label: say("Deadline moved", "समय सीमा बदली") }
                  : { key: "same", label: say("Unchanged", "वही") };
          return <p key={id} className="farm-comparison-row" data-change={badge.key}>
            <b>{id}</b> <span className="change-badge">{badge.label}</span>{" · "}
            {describe(before)}{" → "}{describe(after)}</p>;
        })}
        <p>{say("Estimated benefit before diesel (illustrative)", "डीज़ल से पहले अनुमानित लाभ")} · {money(night.benefit)} → {money(night.proposal.benefit)}</p>
        {(() => { const c = planChange(night, night.proposal); return <>
          <p>{say("Work hours", "काम के घंटे")} · {c.crew[0]} → {c.crew[1]} · {say("Pump hours", "पंप घंटे")} · {c.pump[0]} → {c.pump[1]}</p>
          <p className="small">{say("Nothing changes until you press Recalculate plan. Keep the saved plan by doing nothing.",
            "“योजना फिर बनाएँ” दबाने तक कुछ नहीं बदलेगा। पुरानी योजना रखनी हो तो कुछ न करें।")}</p>
        </>; })()}
      </section>}
      {!closed && night.state !== "action_done" && <>
        <label><input type="checkbox" checked={safe} disabled={disabled} onChange={e => setSafe(e.target.checked)}/> {t("playSafe")}</label>
        <Button variant="primary" disabled={disabled} onClick={() => save("plan", { conservative: safe })}>
          {night.plan_id ? say("Recalculate plan", "योजना फिर बनाएँ") : say("Make plan", "योजना बनाएँ")}
        </Button>
        {!recorded && <Button disabled={disabled} onClick={() => edit(true)}>{say("Edit resources", "संसाधन बदलें")}</Button>}
      </>}
      {night.tasks && <>
        <h3>{say("Saved schedule", "सहेजी गई योजना")} · {recorded}/{night.tasks.length}</h3>
        {offlineStatus && !night.read_only && <p role="status" data-offline={offlineStatus}>{{
          loading: say("Preparing offline access…", "ऑफ़लाइन पहुँच तैयार हो रही है…"),
          ready: say("Ready offline in this tab · schedule and audio", "इस टैब में योजना और आवाज़ ऑफ़लाइन तैयार हैं"),
          text: say("Ready offline in this tab · text only", "इस टैब में केवल लिखित योजना ऑफ़लाइन उपलब्ध है"),
          failed: say("Offline copy unavailable. Stay connected.", "ऑफ़लाइन प्रति उपलब्ध नहीं है। जुड़े रहें।"),
        }[offlineStatus]}</p>}
        <p>{formatTime12(night.forecast_fetched_at)} IST · {night.conservative ? t("playSafe") : say("Standard", "सामान्य")}</p>
        {night.tasks.map(task => {
          const done = night.completed[task.field_id];
          const waiting = task.stop && Date.parse(night.now) < Date.parse(task.stop);
          return <article key={task.field_id}>
            <strong>{CROP_META[task.crop]?.[lang]} · {t("fieldDo_" + task.action)}</strong>
            {!done && Date.parse(night.now) > Date.parse(task.by) && <p>{t("fieldDo_late")}</p>}
            <p>{task.stop ? formatTime12(task.by) + " – " + formatTime12(task.stop)
              : say("By ", "समय सीमा ") + formatTime12(task.by)} IST</p>
            {!done && !night.outdated && task.text_hi && Date.parse(night.now) <= Date.parse(task.by) &&
              <HindiAudio key={task.text_hi} text={task.text_hi} schedule />}
            {done ? <b>✓ {formatTime12(done)}</b> : waiting ? <p>{say("Confirm after the run ends.", "पंप बंद होने के बाद पुष्टि करें।")}</p>
              : <Button disabled={disabled} onClick={() => save("done", { field_id: task.field_id })}>{say("I completed this", "मैंने यह काम किया")}</Button>}
          </article>;
        })}
        {night.outage && <p role="status" data-testid="outage-note">{say("Pump unavailable", "पंप बंद")} · {formatTime12(night.outage.from)} – {formatTime12(night.outage.to)} IST · {say("plan recalculated", "योजना दोबारा बनी")}</p>}
        {!closed && night.state !== "action_done" && !night.read_only && <form className="farm-outage" data-story-focus="outage" onSubmit={e => {
          e.preventDefault();
          const span = new FormData(e.currentTarget).get("span");
          if (span) save("outage", outageTimes(span, night.night));
        }}>
          <fieldset disabled={disabled}>
            <legend>{say("Pump stopped working?", "पंप बंद हो गया?")}</legend>
            <label>{say("Unavailable", "कब बंद रहेगा")}
              <select name="span" defaultValue="">
                <option value="" disabled>{say("Choose hours", "समय चुनें")}</option>
                {OUTAGES.filter(span => Date.parse(outageTimes(span, night.night).from) >= Date.parse(night.now))
                  .map(span => <option key={span} value={span}>{span.replace("-", " – ")} IST</option>)}
              </select>
            </label>
            <Button type="submit">{say("Replan without the pump", "पंप के बिना योजना बनाएँ")}</Button>
            <p className="small">{say("Completed work is kept. Unfinished work is replanned.", "पूरा हुआ काम बना रहेगा। बाकी काम की नई योजना बनेगी।")}</p>
          </fieldset>
        </form>}
        {night.skipped.map(s => <p key={s.field_id} data-testid={`schedule-skip-${s.field_id}`}>{s.text_en || s.text_hi
          ? skippedExplanationText(s, lang === "en" ? "en" : "hi")
          : `${s.field_id} · ${s.reason === "no_window" ? t("fieldNoFrost")
            : s.reason === "too_late" ? t("fieldDo_late") : s.reason === "no_resources"
              ? say("Available resources or timing do not fit", "समय या संसाधन पर्याप्त नहीं हैं") : t("fieldDo_costly")}`}</p>)}
        <details><summary>{say("Estimated benefit before diesel (illustrative)", "डीज़ल से पहले अनुमानित लाभ")}</summary>
          <p>{say("Best combination", "सर्वोत्तम संयोजन")} {money(night.benefit)} · {say("Greedy", "क्रम से चयन")} {money(night.greedy)}</p>
          <p>{t("fieldPlaceholders")}</p>
        </details>
      </>}
    </> : <p>{say("No saved resources.", "संसाधन सहेजे नहीं गए।")}</p>}
    {closed && <form data-story-focus="morning" onSubmit={e => {
      e.preventDefault();
      save("observations", { observations: Object.fromEntries(new FormData(e.currentTarget)) });
    }}>
      <fieldset disabled={disabled}>
        <legend>{say("What did you see?", "आपने क्या देखा?")}</legend>
        <p>{say("Record visible changes only. This does not diagnose frost damage.", "केवल दिखाई देने वाले बदलाव लिखें। यह पाले से नुकसान का निदान नहीं है।")}</p>
        {night.fields.map(f => <label key={f.field_id}>{f.field_id} · {CROP_META[f.crop]?.[lang]}
          <select name={f.field_id} defaultValue={night.observations?.[f.field_id] ?? "unseen"}>
            <option value="unseen">{say("Not checked", "जाँच नहीं की")}</option>
            <option value="clear">{say("No visible changes", "कोई बदलाव नहीं दिखा")}</option>
            <option value="changes">{say("Visible changes", "बदलाव दिखे")}</option>
            <option value="unsure">{say("Unsure", "पक्का नहीं")}</option>
          </select>
        </label>)}
        <Button type="submit" variant="primary">{say("Save observations", "अवलोकन सहेजें")}</Button>
        {night.observed_at && <p role="status">✓ {say("Observations recorded", "अवलोकन दर्ज हुए")} · {formatTime12(night.observed_at)}</p>}
      </fieldset>
    </form>}
    {closed && night.observed_at && <ClaimRecord night={night} runId={runId} />}
    <details>
      <summary>{say("Why these crop thresholds?", "फसल की सीमा कैसे चुनी गई?")}</summary>
      <p>{say("The model counts show agreement, not measured odds. Local calibration is pending.", "मॉडलों की सहमति दिखाई गई है। स्थानीय जाँच बाकी है।")}</p>
      {night.fields.map(f => <article key={f.field_id}>
        <b>{CROP_META[f.crop]?.[lang]} · {f.threshold_c} °C · {f.exposure} h</b>
        <p>{f.models_met}/{f.model_count} {say("models crossed the screen", "मॉडल सीमा तक पहुँचे")}</p>
        <p>{f.threshold_is_placeholder ? say("Demo cutoff only. The paper gives crop context.", "सीमा केवल उदाहरण है। शोध में फसल का संदर्भ है।")
          : say("Reference adapted for this simulation.", "संदर्भ को इस अभ्यास के लिए अपनाया गया।")}</p>
        <a href={f.source} target="_blank" rel="noreferrer">{say("Read source", "स्रोत देखें")} · {new URL(f.source).hostname}</a>
      </article>)}
    </details>
    <ImpactDashboard night={night} />
    <FarmReport night={night} />
    <p className="small">{t("alertAdvisory")} {t("fieldForecastEnds")}</p>
  </section>;
}

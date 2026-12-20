// Step 2: the next job first, then anything that changed. Only one main button shows at a time.
import React, { useId, useState } from "react";
import HindiAudio from "../HindiAudio.jsx";
import { CROP_META, formatTime12 } from "../copy.js";
import { OUTAGES, outageTimes, planChange } from "../farmCompare.js";
import { useLang } from "../langContext.jsx";
import { changeAdvice, duration, jobState, skipReason } from "../tonight.js";
import { Button } from "../ui/index.jsx";
import { Choices, CoverIcon } from "./TonightSetup.jsx";

const ACTION_ICON = { cover: <CoverIcon />, irrigate: "💧" };

export function useJobText() {
  const { lang, t, Listen } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const time = iso => formatTime12(iso);
  const when = task => task.stop ? say(`${time(task.by)} to ${time(task.stop)}`, `${time(task.by)} से ${time(task.stop)} तक`)
    : say(`Finish by ${time(task.by)}`, `${time(task.by)} तक पूरा करें`);
  const crop = key => CROP_META[key]?.[lang === "en" ? "en" : "hi"] ?? key;
  return { lang, t, say, time, when, crop, Listen };
}

export function Job({ task, night, main, disabled, onDone }) {
  const { lang, t, say, time, when, crop, Listen } = useJobText();
  const waiting = night.queued?.includes(task.field_id);
  const done = night.completed?.[task.field_id];
  const { state, left } = jobState(task, done, night.now);
  const note = {
    todo: task.stop ? say(`Starts in ${duration(left, lang)}`, `${duration(left, lang)} में शुरू करें`) : say(`${duration(left, lang)} left`, `${duration(left, lang)} बाकी`),
    running: say(`Keep the pump on until ${time(task.stop ?? task.by)}`, `${time(task.stop ?? task.by)} तक पंप चालू रखें`),
    late: say("The time for this job has passed. Did you do it?", "इस काम का समय निकल गया। क्या आपने यह किया था?"),
    ended: say("The pump time is over. Did you do it?", "पंप का समय पूरा हुआ। क्या आपने यह किया?"),
  }[state];
  const canFinish = !done && !(task.stop && (state === "todo" || state === "running"));
  return <article className="tw-job" data-state={state} data-main={main || undefined}>
    <span className="tw-job-icon" aria-hidden="true">{done ? "✓" : ACTION_ICON[task.action]}</span>
    <div className="tw-job-text">
      <h3>{t("fieldDo_" + task.action)}</h3>
      <p>{CROP_META[task.crop]?.icon} {crop(task.crop)} · {t("fieldLabel", { id: task.field_id })}</p>
      <p className="tw-when">{when(task)}</p>
      {done ? <p className="tw-done">✓ {say("Marked done at", "पूरा बताया गया:")} {time(done)}</p> : <p className="tw-left">{note}</p>}
    </div>
    {waiting && <p className="tw-left">{say("Waiting to sync", "भेजना बाकी")}</p>}
    {!done && !waiting && !night.read_only && <div className="tw-job-actions">
      {canFinish ? <Button variant={main ? "primary" : undefined} className="btn-lg btn-block" disabled={disabled} onClick={() => onDone(task.field_id)}
        aria-label={`${say("Done", "काम हो गया")}: ${crop(task.crop)}`}>✓ {say("Done", "काम हो गया")}</Button>
        : <p className="small">{say(`You can mark this done after ${time(task.stop)}.`, `${time(task.stop)} के बाद इसे पूरा बता सकते हैं।`)}</p>}
      {!night.outdated && task.text_hi && Date.parse(night.now) <= Date.parse(task.by) && (Listen
        ? <Listen text={lang === "en" ? task.text_en : task.text_hi} /> : <HindiAudio key={task.text_hi} text={task.text_hi} schedule />)}
    </div>}
  </article>;
}

function ForecastChanged({ night, advice, disabled, onUse, onKeep }) {
  const { t, say, when, crop } = useJobText();
  const { rows, dropsStarted } = advice;
  const titleId = useId();
  const cropOf = id => crop(night.fields.find(f => f.field_id === id)?.crop);
  const badge = r => !r.before ? say("New job", "नया काम") : !r.after ? say("Removed", "हटाया गया")
    : r.before.action !== r.after.action ? say("Action changed", "काम बदला") : say("Deadline moved", "समय सीमा बदली");
  const line = task => task ? `${t("fieldDo_" + task.action)} · ${when(task)}` : say("No work", "कोई काम नहीं");
  return <section className="tw-changed" aria-labelledby={titleId} data-testid="plan-changed">
    <h3 id={titleId}>⚠️ {night.farm_changed ? say("Your farm details changed", "आपके खेत की जानकारी बदल गई है") : say("The forecast changed", "मौसम का अनुमान बदल गया है")}</h3>
    {rows.length ? <>
      <p>{say("Here is the new advice:", "नई सलाह यह है:")}</p>
      {rows.map(r => <dl key={r.id}>
        <dt>{cropOf(r.id)} · {t("fieldLabel", { id: r.id })} <span className="tag">{badge(r)}</span></dt>
        <dd className="tw-old"><span>{say("Before", "पहले")}</span> {line(r.before)}</dd>
        <dd className="tw-new"><span>{say("Now", "अब")}</span> {line(r.after)}</dd>
      </dl>)}
    </> : <p>{say("The jobs stay the same.", "काम वही रहेंगे।")}</p>}
    {dropsStarted && <p><strong>{say("The new plan leaves out work you may have started. Keep your plan if that work is going on.", "नई योजना में वह काम नहीं है जो शायद शुरू हो चुका है। काम चल रहा हो तो पुरानी योजना रखें।")}</strong></p>}
    <div className="tw-two">
      <Button variant={dropsStarted ? undefined : "primary"} className="btn-lg" disabled={disabled} onClick={onUse}>{say("Use the new plan", "नई योजना अपनाएँ")}</Button>
      <Button variant={dropsStarted ? "primary" : undefined} className="btn-lg" disabled={disabled} onClick={onKeep}>{say("Keep my plan", "पुरानी योजना रखें")}</Button>
    </div>
  </section>;
}

function PumpStopped({ night, disabled, onOutage, onClose }) {
  const { say, time } = useJobText();
  const spans = OUTAGES.filter(span => Date.parse(outageTimes(span, night.night).from) >= Date.parse(night.now));
  const [span, setSpan] = useState("");
  return <form className="tw-outage" aria-label={say("Pump not working", "पंप नहीं चल रहा")} onSubmit={e => { e.preventDefault(); if (span) onOutage(outageTimes(span, night.night)); }}>
    {spans.length ? <>
      <Choices name="span" legend={say("When will the pump be off?", "पंप कब बंद रहेगा?")} value={span} onChange={setSpan}
        options={spans.map(s => { const at = outageTimes(s, night.night); return [s, `${time(at.from)} – ${time(at.to)}`]; })} />
      <p className="small">{say("Work you marked done stays. The rest gets a new plan.", "जो काम हो गया वह बना रहेगा। बाकी की नई योजना बनेगी।")}</p>
    </> : <p>{say("There are no pump hours left tonight.", "आज रात पंप का कोई समय बाकी नहीं है।")}</p>}
    <div className="tw-two">
      {spans.length > 0 && <Button type="submit" variant="primary" disabled={disabled || !span}>{say("Make a new plan", "नई योजना बनाएँ")}</Button>}
      <Button onClick={onClose}>{say("Go back", "वापस")}</Button>
    </div>
  </form>;
}

export default function TonightPlan({ night, disabled, onDone, onReplan, onOutage, onEdit }) {
  const { lang, t, say, time, crop } = useJobText();
  const [kept, setKept] = useState(false);
  const [pumpOff, setPumpOff] = useState(false);
  const completed = night.completed ?? {};
  const jobs = [...night.tasks].sort((a, b) => !!completed[a.field_id] - !!completed[b.field_id] || Date.parse(a.by) - Date.parse(b.by));
  const finished = night.state === "action_done" || (jobs.length > 0 && jobs.every(j => completed[j.field_id]));
  const open = !night.read_only && !finished;
  const advice = open && night.outdated && night.proposal ? changeAdvice(planChange(night, night.proposal).rows, night.now) : null;
  const underWay = advice?.dropsStarted && !advice.rows.length;
  const changed = advice && !underWay;
  const deciding = changed && !kept;
  const short = night.skipped.some(s => s.reason === "no_resources");
  return <>
    {deciding && <ForecastChanged night={night} advice={advice} disabled={disabled} onUse={() => onReplan(!!night.conservative)} onKeep={() => setKept(true)} />}
    {changed && kept && <p role="status" className="tw-note">{say("You kept your plan. It was made with an older forecast.", "आपने पुरानी योजना रखी है। यह पुराने अनुमान से बनी थी।")}{" "}
      <button type="button" className="tw-link" onClick={() => setKept(false)}>{say("See the new advice", "नई सलाह देखें")}</button></p>}
    {underWay && <p role="status" className="tw-note">{say("The forecast changed, but it is too late to start a new job here. Finish the work you started.", "मौसम का अनुमान बदला है, पर अब नया काम शुरू करने का समय नहीं है। जो काम शुरू किया है उसे पूरा करें।")}</p>}
    {night.outdated && !changed && !underWay && !finished && <p role="status" className="tw-note">{night.farm_changed
      ? say("Your farm details changed after this plan was made. Choose “Change people or pump” to make a new one.", "यह योजना बनने के बाद खेत की जानकारी बदली है। नई योजना के लिए “लोग या पंप बदलें” दबाएँ।")
      : say("The forecast changed after this plan was made.", "यह योजना बनने के बाद मौसम का अनुमान बदल गया है।")}</p>}
    {night.outage && <p role="status" className="tw-note" data-testid="outage-note">💧 {say("Pump off", "पंप बंद")}: {time(night.outage.from)} – {time(night.outage.to)}. {say("Your plan was changed for this.", "इसके हिसाब से योजना बदली गई है।")}</p>}

    <div className="tw-jobs" aria-label={say("Your jobs", "आपके काम")} role="group">
      {finished && <p className="tw-finished" role="status">🎉 {say("All work is done. Check your fields in the morning.", "सारा काम हो गया। सुबह अपने खेत देखें।")}</p>}
      {jobs.map((task, i) => <Job key={task.field_id} task={task} night={night} main={i === 0 && !deciding} disabled={disabled} onDone={onDone} />)}
      {!jobs.length && <p className="tw-finished">{short ? say("There are not enough helpers or pump hours for a job tonight.", "आज रात के काम के लिए लोग या पंप का समय कम है।")
        : say("No work needed tonight.", "आज रात कोई काम नहीं करना है।")}</p>}
    </div>

    {night.skipped.length > 0 && <div className="tw-others">
      <h3>{say("Your other fields", "आपके बाकी खेत")}</h3>
      <ul>{night.skipped.map(s => { const f = night.fields.find(x => x.field_id === s.field_id);
        return <li key={s.field_id} data-testid={`schedule-skip-${s.field_id}`}><span aria-hidden="true">{CROP_META[f?.crop]?.icon}</span>
          <span><strong>{crop(f?.crop)} · {t("fieldLabel", { id: s.field_id })}</strong><br />{skipReason(s, lang)}</span></li>; })}</ul>
    </div>}

    {open && <div className="tw-help" data-story-focus="outage">
      <h3>{say("Something changed?", "कुछ बदल गया?")}</h3>
      {pumpOff ? <PumpStopped night={night} disabled={disabled} onOutage={onOutage} onClose={() => setPumpOff(false)} />
        : <div className="tw-two">
          <Button disabled={disabled} onClick={() => setPumpOff(true)}>💧 {say("Pump is not working", "पंप नहीं चल रहा")}</Button>
          {onEdit && <Button disabled={disabled} onClick={onEdit}>👥 {say("Change people or pump", "लोग या पंप बदलें")}</Button>}
          {!onEdit && !changed && <Button disabled={disabled} onClick={() => onReplan(!night.conservative)}>{night.conservative
            ? say("Go back to the normal plan", "सामान्य योजना पर लौटें") : say("Plan for colder weather", "ज़्यादा ठंड मानकर योजना बनाएँ")}</Button>}
        </div>}
    </div>}
  </>;
}

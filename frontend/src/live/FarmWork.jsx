import React, { useEffect, useMemo, useState } from "react";
import { Button } from "../ui/index.jsx";
import { ACTIONS, live, rupees, time12, when } from "./liveApi.js";
import { useAction, useLive } from "./context.jsx";
import { sameForecast } from "./farmNight.js";
import { cropName, serverText } from "./hindi.js";
import "./farmWork.css";

const strategies = {
  recommended: ["Recommended", "सुझाई गई योजना"], budget: ["Lowest cost", "कम खर्च"],
  conservative: ["Wider frost margin", "अधिक सावधानी"], greedy: ["Benefit per work hour", "प्रति घंटे लाभ"],
  no_more_work: ["No more work", "और काम नहीं"],
};
const NO_PLAN = ["No plan saved", "योजना नहीं बनी"];
const outcomes = {
  unseen: ["Not checked", "नहीं देखा"], clear: ["Looks fine", "ठीक है"],
  changes: ["Visible changes", "बदलाव दिखा"], unsure: ["Not sure", "पक्का नहीं"],
};
const clock = i => String((21 + i) % 24).padStart(2, "0") + ":00";
const total = plan => plan.cost_inr + plan.fuel_inr;

function Tasks({ plan, complete, busy, queued = [] }) {
  const { say } = useLive();
  const lines = plan.tasks.map(t => [t.name, say(...ACTIONS[t.action]), t.by
    ? say(`Finish by ${time12(t.by)}`, `${time12(t.by)} तक पूरा करें`)
    : `${time12(t.start)} – ${time12(t.stop)}`].join(" · "));
  return <>
    {!lines.length && <p>{say("No work scheduled under these limits.", "इन सीमाओं में कोई काम तय नहीं है।")}</p>}
    {plan.tasks.map((t, i) => <div key={t.field_id} className="work-job">
      <span>{lines[i]}<small>{t.crew_h} {say("work h", "काम घंटे")} · {rupees(t.cost_inr)}</small></span>
      {t.done_at ? <strong>✓ {when(t.done_at)}</strong> : queued.includes(t.field_id) ? <strong>{say("Waiting to sync", "भेजना बाकी")}</strong> : complete &&
        <Button busy={busy} onClick={() => complete(t.field_id)}>{say("Mark done", "काम पूरा")}</Button>}
    </div>)}
    <p className="small">{plan.crew_h} {say("work h", "काम घंटे")} · {plan.pump_h} {say("pump h", "पंप घंटे")} · {plan.fuel_l} L</p>
    <p>{say("Estimated spend", "अनुमानित खर्च")} <strong>{rupees(total(plan))}</strong> · {say("including diesel", "डीज़ल सहित")} {rupees(plan.fuel_inr)}</p>
    <p className="small">{say("Estimated benefit before diesel", "डीज़ल से पहले अनुमानित लाभ")} · {rupees(plan.benefit_inr)}</p>
  </>;
}

export function Compare({ farm, current, post, busy, save }) {
  const { say } = useLive();
  const [preview, show] = useState(null);
  const [pick, select] = useState("recommended");
  const defaults = current?.limits || farm.resources;
  const options = [
    ["people", "People", "लोग", 1, 24], ["crew_hours", "Total work hours", "कुल काम के घंटे", 0, 24],
    ["pump_hours", "Pump hours", "पंप घंटे", 0, 24], ["cloth_fields", "Fields with covers", "कवर वाले खेत", 0, farm.fields.length],
    ["diesel_l", "Diesel (L)", "डीज़ल (लीटर)", 0, 1000], ["target", "Budget target (fields)", "कम खर्च का लक्ष्य (खेत)", 0, farm.fields.length],
  ];
  function calculate(e) {
    e.preventDefault();
    const values = new FormData(e.currentTarget);
    const limits = {};
    for (const [key] of options) if (values.get(key) !== "") limits[key] = Number(values.get(key));
    if (values.has("down")) limits.outage = { start: +values.get("start"), end: +values.get("end") };
    post("preview", { limits }, data => { show(data); select("recommended"); });
  }
  return <details className="work-box">
    <summary>{say("Compare strategies & pump outages", "योजनाओं और पंप की रुकावट की तुलना")}</summary>
    <form className="live-form" onSubmit={calculate} onChange={() => show(null)}>
      <fieldset disabled={busy}>
        <p className="small">{say("For tonight only. Leave covers and diesel blank for no limit. Count completed work in your totals.",
          "सिर्फ़ आज रात के लिए। कवर और डीज़ल की सीमा न हो तो खाली छोड़ें। पूरे काम को कुल में जोड़ें।")}</p>
        <div className="work-inputs">{options.map(([key, en, hi, min, max], i) =>
          <label key={key}>{say(en, hi)}<input name={key} type="number" min={min} max={max} step="1" required={i < 3}
            defaultValue={defaults[key] ?? (key === "people" ? 1 : "")} /></label>)}</div>
        <label className="live-check"><input type="checkbox" name="down" defaultChecked={!!defaults.outage} />
          {say("Pump unavailable for part of the night", "रात में कुछ समय पंप बंद")}</label>
        <div className="work-inputs outage-hours">{["start", "end"].map((key, i) =>
          <label key={key}>{i ? say("Back at (IST)", "फिर चालू") : say("Off at (IST)", "बंद")}
            <select name={key} defaultValue={defaults.outage?.[key] ?? (i ? 6 : 4)}>
              {Array.from({ length: 10 }, (_, j) => <option key={j} value={i+j}>{clock(i+j)}</option>)}
            </select></label>)}</div>
        <Button type="submit" busy={busy}>{say("Compare plans", "योजनाएँ देखें")}</Button>
      </fieldset>
    </form>
    {preview && <div className="work-preview">
      <p>{say("Preview only · costs and benefits are illustrative.", "सिर्फ़ तुलना · खर्च और लाभ अनुमान हैं।")}</p>
      <p className="small">{say(`Lowest cost aims for ${preview.target} fields. Recommended maximizes estimated benefit before diesel.`,
        `कम खर्च का लक्ष्य ${preview.target} खेत है। सुझाई गई योजना डीज़ल से पहले अनुमानित लाभ बढ़ाती है।`)}</p>
      {Object.entries(preview.plans).map(([id, plan]) =>
        <button type="button" className="work-choice" key={id} aria-pressed={id === pick} disabled={!plan || busy} onClick={() => select(id)}>
          <strong>{say(...strategies[id])}</strong>
          <span>{plan ? `${plan.tasks.length} ${say("fields", "खेत")} · ${rupees(total(plan))}` : say("Target unavailable", "लक्ष्य संभव नहीं")}</span>
        </button>)}
      <h4>{say(...strategies[pick])}</h4>
      <Tasks plan={preview.plans[pick]} />
      {current && <p>{say("Change in spend", "खर्च में बदलाव")} · {rupees(total(preview.plans[pick]) - total(current))}</p>}
      <Button busy={busy} variant="primary" onClick={() => save({ preview: preview.preview, limits: preview.limits, strategy: pick })}>
        {current ? say("Replace unfinished work", "बाकी काम बदलें") : say("Save tonight’s plan", "आज की योजना सहेजें")}</Button>
    </div>}
  </details>;
}

function Record({ row, current, busy, post, farm, data, pending }) {
  const { say, lang } = useLive();
  const ref = { key: row.key, revision: row.revision };
  const changed = !sameForecast(row, data) || row.farm_revision !== farm.revision;
  const done = row.tasks.filter(t => t.done_at).length;
  const morning = row.night < data.night;
  const heading = say(...(strategies[row.strategy] ?? NO_PLAN));
  function print(e) {
    const article = e.currentTarget.closest("article");
    article.classList.add("work-print");
    try { window.print(); } finally { article.classList.remove("work-print"); }
  }
  return <article className="work-sheet">
    <h3>{farm.name} · {row.night}</h3>
    <p className="small">{row.simulated && <strong>{say("Practice only · ", "सिर्फ़ अभ्यास · ")}</strong>}
      {serverText(row.source, lang)} · {when(row.forecast)}</p>
    {current && changed && <p className="live-warn">{say("The farm or forecast changed. Compare again before acting.",
      "खेत या पूर्वानुमान बदला है। काम से पहले फिर तुलना करें।")}</p>}
    <h4>{heading} · {done}/{row.tasks.length} {say("done", "पूरे")}</h4>
    <Tasks plan={row} busy={busy} queued={pending?.key === row.key ? pending.field_ids : []} complete={id => post("complete", { ...ref, field_id: id })} />
    <p className="small">{say("Illustrative values. Observations do not establish cause or loss.",
      "अनुमानित आंकड़े। निरीक्षण से कारण या नुकसान तय नहीं होता।")}</p>
    {row.observed_at && <div><strong>{say("Morning check", "सुबह की जाँच")} · {when(row.observed_at)}</strong>
      {row.fields.map(f => <p key={f.field_id}>{f.name} · {say(...outcomes[row.observations[f.field_id]])}</p>)}</div>}
    {morning ? <form className="live-form" onSubmit={e => {
      e.preventDefault();
      post("observe", { ...ref, observations: Object.fromEntries(new FormData(e.currentTarget)) });
    }}>
      <h4>{say("How do your fields look?", "आपके खेत कैसे दिख रहे हैं?")}</h4>
      {row.fields.map(f => <label key={f.field_id}>{f.name}
        <select name={f.field_id} defaultValue={row.observations?.[f.field_id] || "unseen"}>
          {Object.entries(outcomes).map(([id, labels]) => <option key={id} value={id}>{say(...labels)}</option>)}
        </select></label>)}
      <Button type="submit" busy={busy}>{say("Save morning check", "सुबह की जाँच सहेजें")}</Button>
    </form> : <p className="small">{say("Morning check opens at 6 AM IST in History.", "सुबह 6 बजे पिछली योजनाओं में जाँच भरें।")}</p>}
    <Button onClick={print}>{say("Print / Save PDF", "प्रिंट / PDF सहेजें")}</Button>
  </article>;
}

// Saved nights for one farm, and every way to change them. Finished work waits here while the phone is offline.
export function useFarmWork(farm, loaded) {
  const { say } = useLive();
  const act = useAction();
  const [notice, setNotice] = useState("");
  const [pending, queue] = useState(null);
  const [fresh, setFresh] = useState({}); // newest copy of each record this page has saved
  const records = useMemo(() => {
    if (!loaded) return null;
    const rows = loaded.map(r => fresh[r.key]?.revision > r.revision ? fresh[r.key] : r);
    return [...Object.values(fresh).filter(f => !loaded.some(r => r.key === f.key)), ...rows];
  }, [loaded, fresh]);
  useEffect(() => {
    if (!pending) return;
    const sync = () => post("complete", pending);
    const warn = e => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("online", sync);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("beforeunload", warn);
    };
  }, [pending]);
  // Returns the server's answer, or null when finished work had to be queued.
  async function send(op, body) {
    setNotice("");
    if (pending && (op !== "complete" || pending.key !== body.key || pending.revision !== body.revision)) {
      throw new Error(say("Sync your pending work first.", "पहले बाकी काम भेजें।"));
    }
    const payload = op === "complete" && !body.field_ids
      ? { key: body.key, revision: body.revision, field_ids: [...(pending?.field_ids || []), body.field_id] } : body;
    let result;
    try {
      result = await live(`/farms/${farm.farm_id}/work/${op}`, { method: "POST", body: payload });
    } catch (error) {
      if (op !== "complete" || error.status !== 0) throw error;
      queue(payload);
      return null;
    }
    if (op === "complete") queue(null);
    if (result.record) setFresh(rows => ({ ...rows, [result.record.key]: result.record }));
    return result;
  }
  const post = (op, body, receive) => act.run(async () => {
    const result = await send(op, body);
    if (!result) return;
    if (receive) receive(result); else setNotice(say("Saved", "सहेजा गया"));
  });
  return { records, pending, busy: act.busy, error: act.error, notice, send, post };
}

export function History({ rows, pending, farm, data, busy, post }) {
  const { say } = useLive();
  return <details className="work-box">
    <summary>{say("History & morning checks", "पिछली योजनाएँ और सुबह की जाँच")} · {rows.length}</summary>
    {!rows.length && <p>{say("Saved plans appear here after the night ends at 6 AM IST.",
      "रात खत्म होने पर सुबह 6 बजे सहेजी योजनाएँ यहाँ दिखेंगी।")}</p>}
    {rows.map(r => <details key={r.key}>
      <summary>{r.night} · {say(...(strategies[r.strategy] ?? NO_PLAN))}{r.simulated && say(" · Practice", " · अभ्यास")}</summary>
      <Record pending={pending} row={r} farm={farm} data={data} busy={busy} post={post} />
    </details>)}
  </details>;
}

export function FieldTable({ data }) {
  const { say, lang } = useLive();
  return <div className="table-wrap" tabIndex={0} role="region" aria-label={say("Fields tonight", "आज रात के खेत")}>
    <table className="live-table">
      <thead><tr><th scope="col">{say("Field", "खेत")}</th><th scope="col">{say("Crop", "फसल")}</th>
        <th scope="col">{say("Coldest at field", "खेत पर सबसे ठंडा")}</th><th scope="col">{say("Damage below", "नुकसान इससे नीचे")}</th>
        <th scope="col">{say("Models", "मॉडल")}</th><th scope="col">{say("Risk", "खतरा")}</th></tr></thead>
      <tbody>{data.fields.map(f => (
        <tr key={f.field_id}><th scope="row">{f.name}</th><td>{cropName(f.crop, f.stage, lang)}</td>
          <td>{f.lowest_field_c} °C</td><td>{f.threshold_c} °C</td><td>{serverText(f.agreement, lang)}</td>
          <td>{f.at_risk ? say(`Frost ${time12(f.frost_windows[0].from)}`, `पाला ${time12(f.frost_windows[0].from)}`) : say("No", "नहीं")}</td></tr>))}
      </tbody>
    </table>
  </div>;
}

export function FieldHours({ data, crops }) {
  const { say } = useLive();
  const [id, choose] = useState("");
  const f = data.fields.find(row => row.field_id === id) || data.fields[0];
  const rule = crops?.find(c => c.crop === f.crop && c.stage === f.stage);
  return <details className="work-box">
    <summary>{say("Hourly field temperatures & evidence", "हर घंटे का तापमान और स्रोत")}</summary>
    <div className="live-form"><label>{say("Choose field", "खेत चुनें")}
      <select value={f.field_id} onChange={e => choose(e.target.value)}>
        {data.fields.map(field => <option key={field.field_id} value={field.field_id}>{field.name}</option>)}
      </select></label></div>
    <p>{say("Estimated field temperature", "खेत का अनुमानित तापमान")} · {say("Threshold", "सीमा")} {f.threshold_c} °C
      {f.threshold_is_placeholder && say(" · provisional", " · अस्थायी")}</p>
    <ol className="work-hours">{f.hourly.map(h => <li key={h.hour} data-cold={h.field_c <= f.threshold_c}>
      <small>{time12(h.hour)}{h.interpolated && "*"}</small><strong>{h.field_c}°C</strong>
      {h.field_c <= f.threshold_c && <small>{say("At or below", "सीमा या कम")}</small>}
    </li>)}</ol>
    <p className="small">{say("* Interpolated. Exposure duration also matters. No estimate after 5 AM.",
      "* बीच के समय का अनुमान। ठंड की अवधि भी महत्वपूर्ण है। सुबह 5 के बाद अनुमान नहीं है।")}</p>
    {rule?.source && <p className="small">{say("Crop source", "फसल का स्रोत")} · {rule.source.startsWith("https://")
      ? <a href={rule.source} target="_blank" rel="noreferrer">{rule.source}</a> : rule.source}</p>}
  </details>;
}

import { FarmWork, FieldHours } from "./FarmWork.jsx";
import LiveListen from "./LiveListen.jsx";
import ShareAlert from "../ShareAlert.jsx";
import React, { useEffect, useState } from "react";
import { Button, EmptyState, Section } from "../ui/index.jsx";
import { ACTIONS, POSITIONS, blankField, fieldPayload, live, rupees, time12, when } from "./liveApi.js";
import { Notice, useAction, useLive, useResource } from "./context.jsx";
import CropPhotos from "./CropPhotos.jsx";
import { UnreadMessages } from "./LiveMessages.jsx";
import { LiveNight } from "../NightScene.jsx";

function cropLabel(crops, crop, stage) {
  const row = crops?.find(c => c.crop === crop && c.stage === stage);
  return row?.label || `${crop} · ${stage.replace(/_/g, " ")}`;
}

function spokenPlan(farm, data, alert, say) {
  const lines = [farm.name, say(`Night of ${data.night}`, `${data.night} की रात`)];
  if (data.status === "no_forecast") return say("No forecast for tonight yet.", "आज रात का पूर्वानुमान अभी नहीं है।");
  if (data.status === "no_fields") return say("Add your fields first.", "पहले अपने खेत जोड़ें।");
  if (data.simulated) lines.push(say("Practice forecast. No real warning.", "यह अभ्यास है। असली चेतावनी नहीं है।"));
  if (data.stale) lines.push(say("Old forecast, treat with care.", "पुराना पूर्वानुमान, सावधानी रखें।"));
  lines.push(alert
    ? say(`Frost risk from about ${time12(alert.first_frost)} on ${alert.fields.join(", ")}.`,
      `लगभग ${time12(alert.first_frost)} से ${alert.fields.join(", ")} पर पाले का खतरा है।`)
    : say("No frost expected tonight in this forecast.", "इस पूर्वानुमान में आज रात पाला नहीं है।"));
  for (const t of data.tasks || []) {
    lines.push(t.action === "irrigate"
      ? say(`${t.name}. Run the pump from ${time12(t.start)} to ${time12(t.stop)}.`,
        `${t.name}। ${time12(t.start)} से ${time12(t.stop)} तक पंप चलाएँ।`)
      : say(`${t.name}. Finish covering the crop by ${time12(t.by)}.`,
        `${t.name}। ${time12(t.by)} तक फसल ढकें।`));
  }
  return lines.join("\n");
}

export function TonightCard({ farm, crops, canOpen }) {
  const { say, lang } = useLive();
  const { data, error, reload } = useResource(`/farms/${farm.farm_id}/tonight`);
  const work = useResource(canOpen ? `/farms/${farm.farm_id}/work` : null);
  const act = useAction();
  if (error) return <Section title={farm.name}><Notice error={error} /></Section>;
  if (!data) return <Section title={farm.name}><p aria-busy="true">{say("Checking…", "जाँच हो रही है…")}</p></Section>;
  const current = work.data?.records.find(r => r.night === data.night && r.simulated === data.simulated && data.status === "ok");
  const changed = current && (current.forecast !== data.forecast_fetched_at || current.farm_revision !== farm.revision);
  const alert = data.alert?.status === "active" ? data.alert : null;
  return (
    <Section title={farm.name} className="live-tonight" id={`tonight-${farm.farm_id}`}
      eyebrow={say(`Night of ${data.night}`, `${data.night} की रात`)}
      actions={<Button onClick={() => { reload(); work.reload(); }}>{say("Check again", "फिर जाँचें")}</Button>}>
      {canOpen && <LiveListen text={spokenPlan(farm, current ? {
        ...data, tasks: changed ? [] : current.tasks.filter(t => !t.done_at),
      } : data, alert, say) + (changed ? say(" Saved plan is out of date. Compare again.", " योजना पुरानी है। फिर तुलना करें।") : "")} />}
      {data.simulated && data.status === "ok" && <p className="live-warn">{data.forecast_source?.startsWith("Practice")
        ? say("Practice weather: a simulated cold night for training. Not a real warning.", "अभ्यास मौसम: प्रशिक्षण के लिए नकली ठंडी रात। यह असली चेतावनी नहीं है।")
        : say(`Test forecast (${data.forecast_source}). Not real weather.`, `परीक्षण पूर्वानुमान (${data.forecast_source})। असली मौसम नहीं।`)}</p>}
      {data.status === "no_forecast" && <EmptyState title={say("No forecast for tonight yet", "आज रात का पूर्वानुमान अभी नहीं")}>
        {say("Forecasts are fetched every hour from 3 PM. Your coordinator can fetch one now.",
          "पूर्वानुमान दोपहर 3 बजे से हर घंटे आता है। आपके समन्वयक अभी ला सकते हैं।")}</EmptyState>}
      {canOpen && (data.status === "no_forecast" || data.stale) &&
        <Button busy={act.busy} onClick={() => act.run(async () => {
          await live(`/farms/${farm.farm_id}/forecast`, { method: "POST", body: {} });
          reload();
        })}>{say("Fetch tonight’s weather", "आज रात का मौसम लाएँ")}</Button>}
      {data.status === "no_fields" && <EmptyState title={say("Add your fields first", "पहले अपने खेत जोड़ें")} />}
      {data.status === "ok" && <>
        {alert ? (
          <div className="live-alert" role="alert" data-testid="live-alert">
            <strong>{say("Frost risk tonight", "आज रात पाले का खतरा")}</strong>
            <span>{say(`From about ${time12(alert.first_frost)} on: ${alert.fields.join(", ")}`,
              `लगभग ${time12(alert.first_frost)} से: ${alert.fields.join(", ")}`)}</span>
            {canOpen && !data.stale && <ShareAlert lang={lang} simulated={data.simulated}
              text={say(`Night of ${data.night}. Frost possible from about ${time12(alert.first_frost)} IST. Check the latest forecast in Pehle.`,
                `${data.night} की रात लगभग ${time12(alert.first_frost)} (भारतीय समय) से पाला पड़ सकता है। पहले में ताज़ा पूर्वानुमान देखें।`)} />}
            {canOpen && (alert.opened_at
              ? <span className="small">{say(`Read at ${time12(alert.opened_at)}`, `${time12(alert.opened_at)} पर पढ़ा`)}</span>
              : <Button variant="primary" busy={act.busy} onClick={() => act.run(async () => {
                  await live(`/farms/${farm.farm_id}/alert/opened`, { method: "PUT", body: {} }); reload(); })}>
                  {say("I have read this", "मैंने पढ़ लिया")}</Button>)}
          </div>
        ) : <p className="live-ok" role="status" data-testid="live-clear">{say("No frost expected tonight in this forecast.",
          "इस पूर्वानुमान में आज रात पाला नहीं है।")}</p>}
        <p className="small muted">{say(`Forecast from ${when(data.forecast_fetched_at)} (${data.forecast_age_h} h old)`,
          `पूर्वानुमान ${when(data.forecast_fetched_at)} का (${data.forecast_age_h} घंटे पुराना)`)}
          {data.stale && <strong> · {say("Old forecast, treat with care", "पुराना पूर्वानुमान, सावधानी रखें")}</strong>}</p>
        <LiveNight data={data} lang={lang} />
        {!current && data.tasks.length > 0 && <>
          <h3>{say("What to do", "क्या करें")}</h3>
          <ol className="live-tasks">{data.tasks.map(t => (
            <li key={t.field_id}><strong>{t.name} · {say(...ACTIONS[t.action])}</strong>
              <span>{t.action === "irrigate"
                ? say(`${time12(t.start)} – ${time12(t.stop)}`, `${time12(t.start)} – ${time12(t.stop)}`)
                : say(`Finish by ${time12(t.by)}`, `${time12(t.by)} तक पूरा करें`)} · {t.crew_h} {say("work h", "काम घंटे")} · {rupees(t.cost_inr)}</span>
            </li>))}</ol>
        </>}
        {!current && data.skipped.filter(s => s.reason !== "no_window").map(s => (
          <p key={s.field_id} className="small">{s.name}: {s.why}</p>))}
      </>}
      <Notice error={act.error} />
      {canOpen && <Notice error={work.error} />}
      {work.data && <FarmWork key={data.night + data.forecast_fetched_at + data.simulated}
        farm={farm} data={data} current={current} history={work.data.records} refresh={work.reload} />}
      {data.status === "ok" && <>
        <FieldHours data={data} crops={crops} />
        <div className="table-wrap" tabIndex={0} role="region" aria-label={say("Fields tonight", "आज रात के खेत")}>
          <table className="live-table">
            <thead><tr><th scope="col">{say("Field", "खेत")}</th><th scope="col">{say("Crop", "फसल")}</th>
              <th scope="col">{say("Coldest at field", "खेत पर सबसे ठंडा")}</th><th scope="col">{say("Damage below", "नुकसान इससे नीचे")}</th>
              <th scope="col">{say("Models", "मॉडल")}</th><th scope="col">{say("Risk", "खतरा")}</th></tr></thead>
            <tbody>{data.fields.map(f => (
              <tr key={f.field_id}><th scope="row">{f.name}</th><td>{cropLabel(crops, f.crop, f.stage)}</td>
                <td>{f.lowest_field_c} °C</td><td>{f.threshold_c} °C</td><td>{f.agreement}</td>
                <td>{f.at_risk ? say(`Frost ${time12(f.frost_windows[0].from)}`, `पाला ${time12(f.frost_windows[0].from)}`) : say("No", "नहीं")}</td></tr>))}
            </tbody>
          </table>
        </div>
        <details className="small"><summary>{say("How this is worked out", "यह कैसे निकाला गया")}</summary>
          <ul>{data.assumptions.map(a => <li key={a}>{a}</li>)}</ul></details>
      </>}
    </Section>
  );
}

export function FarmerTonight() {
  const { say } = useLive();
  const farms = useResource("/farms");
  const crops = useResource("/crops");
  if (farms.error) return <Notice error={farms.error} />;
  if (!farms.data) return <p aria-busy="true">…</p>;
  if (!farms.data.farms.length) return <EmptyState title={say("No farm yet", "अभी कोई खेत नहीं")}>
    {say("Add your fields under My farm to get tonight's frost check.", "आज रात की पाला जाँच के लिए “मेरा खेत” में अपने खेत जोड़ें।")}</EmptyState>;
  return <>
    <UnreadMessages />
    {farms.data.farms.map(f => <TonightCard key={f.farm_id} farm={f} crops={crops.data?.crops} canOpen />)}
  </>;
}

export function FieldsEditor({ rows, setRows, crops }) {
  const { say } = useLive();
  const stages = crops || [];
  const update = (i, patch) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <fieldset className="live-fields">
      <legend>{say("Fields", "खेत")}</legend>
      {rows.map((r, i) => (
        <div key={i} className="live-field" role="group" aria-label={r.name || `Field ${i + 1}`}>
          <label>{say("Name", "नाम")}<input value={r.name} maxLength={40} required onChange={e => update(i, { name: e.target.value })} /></label>
          <label>{say("Crop and stage", "फसल और अवस्था")}
            <select value={`${r.crop}|${r.stage}`} onChange={e => { const [crop, stage] = e.target.value.split("|"); update(i, { crop, stage }); }}>
              {stages.map(c => <option key={`${c.crop}|${c.stage}`} value={`${c.crop}|${c.stage}`}>
                {cropLabel(stages, c.crop, c.stage)} (≤ {c.threshold_c} °C)</option>)}
            </select></label>
          <label>{say("Position", "स्थान")}
            <select value={r.position} onChange={e => update(i, { position: e.target.value })}>
              {Object.entries(POSITIONS).map(([k, v]) => <option key={k} value={k}>{say(...v)}</option>)}
            </select></label>
          <label>{say("Area (acres)", "क्षेत्र (एकड़)")}<input type="number" min="0.05" max="100" step="0.05" required
            value={r.area_acres} onChange={e => update(i, { area_acres: e.target.value })} /></label>
          <label>{say("Crop value (₹, your estimate)", "फसल का मूल्य (₹, आपका अनुमान)")}<input type="number" min="0" max="10000000" step="500" required
            value={r.value_inr} onChange={e => update(i, { value_inr: e.target.value })} /></label>
          {rows.length > 1 && <Button onClick={() => setRows(rows.filter((_, j) => j !== i))}>{say("Remove", "हटाएँ")}</Button>}
        </div>))}
      {rows.length < 10 && <Button onClick={() => setRows([...rows, blankField(rows.length)])}>{say("Add a field", "खेत जोड़ें")}</Button>}
    </fieldset>
  );
}

export function ResourcesEditor({ value, onChange }) {
  const { say } = useLive();
  return (
    <fieldset className="live-resources">
      <legend>{say("Help available on a cold night", "ठंडी रात में उपलब्ध मदद")}</legend>
      <label>{say("Work hours (all helpers together)", "काम के घंटे (सभी मिलाकर)")}<input type="number" min="0" max="24" step="1"
        value={value.crew_hours} onChange={e => onChange({ ...value, crew_hours: Number(e.target.value) })} /></label>
      <label>{say("Pump hours", "पंप के घंटे")}<input type="number" min="0" max="24" step="1"
        value={value.pump_hours} onChange={e => onChange({ ...value, pump_hours: Number(e.target.value) })} /></label>
    </fieldset>
  );
}

export function FarmForm({ farm, crops, onSaved }) {
  const { say } = useLive();
  const [rows, setRows] = useState(farm.fields);
  const [resources, setResources] = useState(farm.resources);
  const act = useAction();
  const [saved, setSaved] = useState(false);
  useEffect(() => { setRows(farm.fields); setResources(farm.resources); }, [farm]);
  return (
    <form className="live-form" onSubmit={e => { e.preventDefault(); setSaved(false); act.run(async () => {
      const data = await live(`/farms/${farm.farm_id}`, { method: "PUT",
        body: { revision: farm.revision, fields: fieldPayload(rows), resources } });
      setSaved(true); onSaved(data.farm); }); }}>
      <FieldsEditor rows={rows} setRows={setRows} crops={crops} />
      <ResourcesEditor value={resources} onChange={setResources} />
      <Button type="submit" variant="primary" busy={act.busy}>{say("Save farm", "खेत सहेजें")}</Button>
      {saved && <p role="status" className="live-ok">{say("Saved. Tonight's check uses these fields.", "सहेजा गया।")}</p>}
      <Notice error={act.error} />
    </form>
  );
}

function NewOwnFarm({ crops, onDone }) {
  const { say } = useLive();
  const villages = useResource("/villages");
  const zones = useResource("/zones");
  const [name, setName] = useState("");
  const [zone, setZone] = useState("");
  const [rows, setRows] = useState([blankField(0)]);
  const [resources, setResources] = useState({ crew_hours: 6, pump_hours: 3 });
  const act = useAction();
  if (villages.error || zones.error) return <Notice error={villages.error || zones.error} />;
  if (!villages.data || !zones.data) return <p aria-busy="true">…</p>;
  const choice = zones.data.zones.find(z => z.zone_id === zone) || zones.data.zones[0];
  if (!choice) return <p className="live-warn">{say("Your village has no weather zone yet. Ask your coordinator to add one.",
    "आपके गाँव में अभी मौसम क्षेत्र नहीं है। समन्वयक से जोड़ने को कहें।")}</p>;
  return (
    <form className="live-form" aria-label={say("Add your farm", "अपना खेत जोड़ें")} onSubmit={e => { e.preventDefault(); act.run(async () => {
      await live("/farms", { method: "POST", body: { name, village_id: choice.village_id, zone_id: choice.zone_id,
        fields: fieldPayload(rows), resources } });
      onDone(); }); }}>
      <label>{say("Farm name", "खेत का नाम")}<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
      <label>{say("Weather zone (nearest to your fields)", "मौसम क्षेत्र (खेतों के सबसे पास)")}
        <select value={choice.zone_id} onChange={e => setZone(e.target.value)}>
          {zones.data.zones.map(z => <option key={z.zone_id} value={z.zone_id}>{z.name}</option>)}</select></label>
      <FieldsEditor rows={rows} setRows={setRows} crops={crops} />
      <ResourcesEditor value={resources} onChange={setResources} />
      <p className="small muted">{say("Save your farm first. Then you can add crop photos here, under My farm.",
        "पहले अपना खेत सहेजें। फिर यहीं “मेरा खेत” में फसल की फोटो जोड़ सकते हैं।")}</p>
      <Button type="submit" variant="primary" busy={act.busy}>{say("Add farm", "खेत जोड़ें")}</Button>
      <Notice error={act.error} />
    </form>
  );
}

export function MyFarm() {
  const { say } = useLive();
  const farms = useResource("/farms");
  const crops = useResource("/crops");
  if (farms.error) return <Notice error={farms.error} />;
  if (!farms.data || !crops.data) return <p aria-busy="true">…</p>;
  if (!farms.data.farms.length) return (
    <Section title={say("Add your farm", "अपना खेत जोड़ें")} id="add-farm"
      description={say("Enter each field once. Tonight's frost check starts with the next forecast.",
        "हर खेत एक बार भरें। अगले पूर्वानुमान से आज रात की जाँच शुरू होगी।")}>
      <NewOwnFarm crops={crops.data.crops} onDone={farms.reload} />
    </Section>);
  return farms.data.farms.map(f => (
    <Section key={f.farm_id} title={f.name} description={say("Edit your fields and the help you have on a cold night.",
      "अपने खेत और ठंडी रात की मदद बदलें।")}>
      <FarmForm farm={f} crops={crops.data.crops} onSaved={farms.reload} />
      <CropPhotos farm={f} canAdd canDelete />
    </Section>));
}

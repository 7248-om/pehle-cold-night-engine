import React, { useRef } from "react";
import { reportSections, taskList } from "../farmCompare.js";
import { compareImpact } from "../impactSummary.js";
import { money } from "../fieldPlan.js";
import { CROP_META, formatTime12 } from "../copy.js";
import { useLang } from "../langContext.jsx";
import { Button } from "../ui/index.jsx";

const OBSERVED = { unseen: ["Not checked", "जाँच नहीं की"], clear: ["No visible changes", "कोई बदलाव नहीं दिखा"],
  changes: ["Visible changes", "बदलाव दिखे"], unsure: ["Unsure", "पक्का नहीं"] };

// Live mode can show several farms. Only the report whose button was pressed is printed.
function print(own) {
  const others = [...document.querySelectorAll(".farm-report")].filter(el => el !== own);
  others.forEach(el => { el.hidden = true; });
  document.body.classList.add("printing-report");
  const done = () => {
    document.body.classList.remove("printing-report");
    others.forEach(el => { el.hidden = false; });
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

// B05: one printable page from the night as it stood at the replay time.
// The browser's "Save as PDF" keeps Devanagari text as text.
export default function FarmReport({ night }) {
  const { lang, nameOf, names, live, real } = useLang();
  const page = useRef(null);
  const say = (en, hi) => lang === "en" ? en : hi;
  const r = reportSections(night);
  const impact = compareImpact(night);
  const byPlan = new Map(impact.revisions.map(item => [item.planId, item]));
  const at = iso => iso ? formatTime12(iso) + " IST" : "—";
  return <>
    <div className="farm-report-actions">
      <Button onClick={() => print(page.current)}>{say("Print or save farm report", "खेत की रिपोर्ट प्रिंट / सेव करें")}</Button>
    </div>
    <article ref={page} className="farm-report" data-testid="farm-report" lang={lang === "en" ? "en" : "hi"}>
      <p className="farm-report-mark">{real ? say("FARMER’S OWN RECORD · not a claim · not a loss assessment", "किसान का अपना रिकॉर्ड · यह दावा या नुकसान का आकलन नहीं है")
        : say("SIMULATED RECORD · not a claim · not a loss assessment",
          "अभ्यास रिकॉर्ड · यह दावा या नुकसान का आकलन नहीं है")}</p>
      <h1>{live ? say(`Pehle farm report · ${night.farm_name} · night of ${night.night}`, `पहले · ${night.farm_name} की रिपोर्ट · ${night.night} की रात`) : r.title}</h1>
      <p>{say("As of", "समय")} {at(r.asOf)} · {say("forecast captured", "पूर्वानुमान")} {at(r.forecast)}</p>

      <h2>{say("Plan revisions", "योजना में बदलाव")}</h2>
      {r.revisions.length ? <table><thead><tr>
        <th>{say("Plan", "योजना")}</th><th>{say("Made at", "कब बनी")}</th><th>{say("Forecast", "पूर्वानुमान")}</th>
        <th>{say("Tasks", "काम")}</th><th>{say("Fields", "खेत")}</th><th>{say("Pump h", "पंप घंटे")}</th>
        <th>{say("Estimated cash spend (action + diesel)", "अनुमानित खर्च (काम + डीज़ल)")}</th>
        <th>{say("Estimated benefit before diesel (illustrative)", "डीज़ल से पहले अनुमानित लाभ")}</th></tr></thead>
        <tbody>{r.revisions.map(p => {
          const stats = byPlan.get(p.id);
          return <tr key={p.id}>
            <td>{p.id}{p.conservative ? " · " + say("conservative", "सुरक्षित") : ""}</td><td>{at(p.at)}</td><td>{at(p.forecast)}</td>
            <td>{taskList(p.tasks, lang, names)}{p.outage ? ` · ${say("pump off", "पंप बंद")} ${at(p.outage.from)}–${at(p.outage.to)}` : ""}</td>
            <td>{stats?.fieldsScheduled ?? p.tasks.length}</td>
            <td>{stats?.pumpH ?? 0} h</td>
            <td>{money(stats?.cashSpendInr ?? 0)} ({money(stats?.actionCostInr ?? 0)} + {money(stats?.fuelInr ?? 0)})</td>
            <td>{money(p.benefit)}</td></tr>;
        })}</tbody></table>
        : <p>{say("No plan was made by this time.", "इस समय तक कोई योजना नहीं बनी।")}</p>}

      <h2>{say("Work", "काम")}</h2>
      {r.tasks.length ? <ul>{r.tasks.map(t => <li key={t.field_id}>
        {nameOf(t.field_id)} · {CROP_META[t.crop]?.[lang === "en" ? "en" : "hi"] ?? t.crop} · {taskList([t], lang, names)} · {say("by", "समय")} {at(t.by)}
        {t.stop ? ` – ${at(t.stop)}` : ""} · {t.done ? say("reported done ", "पूरा बताया ") + at(t.done) : say("not reported", "पूरा नहीं बताया")}
      </li>)}</ul> : <p>{say("No scheduled work.", "कोई तय काम नहीं।")}</p>}

      <h2>{say("Morning observations", "सुबह के अवलोकन")}</h2>
      {r.observations ? <ul>{Object.entries(r.observations).map(([id, v]) =>
        <li key={id}>{nameOf(id)} · {OBSERVED[v]?.[lang === "en" ? 0 : 1] ?? v}</li>)}
        <li>{say("Recorded", "दर्ज")} {at(r.observedAt)}</li></ul>
        : <p>{say("None recorded by this time.", "इस समय तक कुछ दर्ज नहीं।")}</p>}

      <h2>{say("Evidence and limits", "स्रोत और सीमाएँ")}</h2>
      <ul>{r.fields.map(f => <li key={f.field_id}>{nameOf(f.field_id)} · {f.threshold_c} °C · {f.models_met}/{f.model_count} {say("models", "मॉडल")}
        {f.threshold_is_placeholder ? " · " + (live ? say("placeholder limit", "अस्थायी सीमा") : say("demo placeholder", "उदाहरण सीमा")) : ""} · {f.source}</li>)}</ul>
      <p>{say("Model agreement is not a probability. Costs, values and field cooling are placeholders. This record supports an official report; it does not replace it.",
        "मॉडलों की सहमति संभावना नहीं है। खर्च, मूल्य और खेत की ठंडक उदाहरण हैं। यह रिकॉर्ड आधिकारिक रिपोर्ट की जगह नहीं लेता।")}</p>
    </article>
  </>;
}

import React, { useEffect, useState } from "react";
import { fetchFieldComparison } from "../apiClient.js";
import { adviceText, OUTAGES, scenarioRows, spend, STRATEGIES, taskList } from "../farmCompare.js";
import { money } from "../fieldPlan.js";
import { useLang } from "../langContext.jsx";
import { Skeleton } from "../ui/index.jsx";

// A01, A02, A03 (read-only) and A05 on the same inputs as the what-if controls above.
export default function FarmCompare({ runId, asOf, crewHours, pumpHours, fieldCount }) {
  const { lang } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const [target, setTarget] = useState("");
  const [pumpDown, setPumpDown] = useState("");
  const [result, setResult] = useState({});

  useEffect(() => {
    if (!runId) return;
    let current = true;
    setResult(prev => ({ data: prev.data }));
    fetchFieldComparison(runId, { asOf, crewHours, pumpHours, target: target || null, pumpDown })
      .then(data => { if (current) setResult({ data }); })
      .catch(error => { if (current) setResult({ error }); });
    return () => { current = false; };
  }, [runId, asOf, crewHours, pumpHours, target, pumpDown]);

  const { data, error } = result;
  if (error) return <p role="alert">{say("Comparison unavailable: ", "तुलना उपलब्ध नहीं: ")}{error.message}</p>;
  if (!data) return <div role="status"><Skeleton blocks={2} /></div>;
  if (data.status !== "ok") return <p role="status">{say("No forecast yet.", "अभी पूर्वानुमान नहीं है।")}</p>;

  return <section className="stack farm-compare" aria-labelledby="fc-title" data-testid="farm-compare">
    <div>
      <h3 id="fc-title">{say("Compare options", "विकल्पों की तुलना")}</h3>
      <p className="small muted">{say("Same forecast and resources for every option. Illustrative placeholder money only.",
        "हर विकल्प के लिए वही पूर्वानुमान और संसाधन। रकम केवल उदाहरण है।")}</p>
    </div>

    <div className="farm-inputs">
      <label>{say("Fields to protect (budget)", "कितने खेत बचाएँ (कम खर्च)")}
        <select value={target} onChange={e => setTarget(e.target.value)}>
          <option value="">{say("Same as recommended", "सुझाई योजना जितने")}</option>
          {Array.from({ length: fieldCount }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label>{say("Pump unavailable (what-if)", "पंप बंद (अगर ऐसा हो)")}
        <select value={pumpDown} onChange={e => setPumpDown(e.target.value)}>
          <option value="">{say("Pump works all night", "पंप पूरी रात चालू")}</option>
          {OUTAGES.map(span => <option key={span} value={span}>{span.replace("-", " – ")} IST</option>)}
        </select>
      </label>
    </div>

    <div className="fc-strategies">
      {data.strategies.map(s => <article key={s.strategy} className="card fc-strategy" data-strategy={s.strategy}>
        <h4>{STRATEGIES[s.strategy][lang === "en" ? "en" : "hi"]}</h4>
        {s.feasible ? <>
          <p><strong>{taskList(s.tasks, lang)}</strong></p>
          <p>{say("Estimated benefit before diesel", "डीज़ल से पहले अनुमानित लाभ")} {money(s.net_benefit_inr)} · {say("Estimated cash spend (action + diesel)", "अनुमानित खर्च (काम + डीज़ल)")} {money(spend(s))}</p>
          <p className="small muted">{s.crew_h} {say("crew h", "घंटे काम")} · {s.pump_h} {say("pump h", "घंटे पंप")}</p>
          <p className="small muted">{s.why}</p>
        </> : <p role="status">{say(`No plan protects ${s.target} field(s) with these resources.`,
          `इन संसाधनों से ${s.target} खेत नहीं बच सकते।`)}</p>}
      </article>)}
    </div>

    <p className="fc-advice" data-testid="resource-advice">💡 {adviceText(data.resource_advice, lang)}</p>
    {data.pump_down && <p role="status">{say("Pump outage applied", "पंप बंद मानकर")} · {data.pump_down.from.slice(11, 16)}–{data.pump_down.to.slice(11, 16)} IST</p>}

    <div className="table-wrap" tabIndex={0} role="region" aria-label={say("Money and work table", "खर्च और काम की तालिका")}>
      <table className="fc-table">
        <caption>{say("Money and work on the same inputs (placeholders)", "एक ही जानकारी पर खर्च और काम (उदाहरण)")}</caption>
        <thead><tr>
          <th scope="col">{say("Option", "विकल्प")}</th><th scope="col">{say("Tasks", "काम")}</th>
          <th scope="col">{say("Action cost", "काम का खर्च")}</th><th scope="col">{say("Diesel", "डीज़ल")}</th>
          <th scope="col">{say("Crew / pump h", "काम / पंप घंटे")}</th><th scope="col">{say("Estimated benefit before diesel", "डीज़ल से पहले अनुमानित लाभ")}</th>
          <th scope="col">{say("Fits?", "संभव?")}</th>
        </tr></thead>
        <tbody>{scenarioRows(data.scenarios, lang === "en" ? "en" : "hi").map(r => <tr key={r.key}>
          <th scope="row">{r.label}</th><td>{r.tasks}</td><td>{r.cost}</td><td>{r.fuel}</td><td>{r.work}</td>
          <td>{r.benefit}</td><td>{r.feasible ? say("Yes", "हाँ") : say("No", "नहीं")}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <div className="small muted">{data.assumptions.map(a => <p key={a}>{a}</p>)}</div>
  </section>;
}

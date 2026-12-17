import React, { useState } from "react";
import { summarizeModels } from "./cropEvidence.js";

const percent = value => (value * 100).toFixed(1) + "%";
const name = id => id.replace("model_", "Model ").toUpperCase();

export default function CropEvidence({ data, rule }) {
  const [omitted, setOmitted] = useState("");
  const farmer = data.decisions.find(d => d.audience === "farmer");
  if (!rule || !farmer) return null;
  const { models, hits, exclusions } = summarizeModels(data.hourly, farmer.threshold);
  const test = exclusions.find(e => e.id === omitted);
  const flips = exclusions.filter(e => e.crosses !== farmer.should_alert);
  const duration = rule.minimum_exposure_hours;
  return (
    <section className="crop-proof" aria-label="Crop evidence">
      <h3>Why this crop decision?</h3>
      <strong>{hits} of {models.length} models meet the crop rule</strong>
      <p>Adjusted temperature at or below {data.damage_threshold_c}°C
        {duration ? ` for a span of ${duration} hours within one model. This needs ${duration + 1} consecutive hourly samples. Gaps break the sequence.` : "."}
        {" "}{rule.evidence} <a href={rule.source} target="_blank" rel="noreferrer">Read the source ↗</a>
      </p>
      <p>Current score {percent(farmer.p_event)} · Review requires more than {percent(farmer.threshold)}.
        {models.length === 1 && " This score uses the single-model fallback."}</p>
      {exclusions.length > 0 && <>
        <strong>{flips.length ? `The decision changes without ${flips.map(f => name(f.id)).join(" or ")}.` :
          "The decision holds when any one model is removed."}</strong>
        <label>Test model sensitivity{" "}
          <select value={omitted} onChange={e => setOmitted(e.target.value)}>
            <option value="">All models</option>
            {models.map(m => <option key={m.id} value={m.id}>Exclude {name(m.id)}</option>)}
          </select>
        </label>
        <div aria-live="polite">{test && <>Preview · {percent(test.score)} · {test.crosses ? "Above" : "At or below"} the cutoff. Saved alerts stay unchanged.</>}</div>
      </>}
      <details>
        <summary>Compare air temperature and estimated cooling</summary>
        <p>At each model’s coldest adjusted hour, subtract estimated cooling from forecast air temperature at 2 m. The range shows model spread, with no guaranteed confidence level.</p>
        {models.map(({ id, coldest: row, qualifies, hours }) =>
          <p key={id}><strong>{name(id)}</strong> · {row.temp_2m_c}°C − {row.cooling_c}°C = {row.effective_c}°C
            {duration ? ` · Longest cold span ${hours} h` : ""} · {qualifies ? "Meets rule" : "Does not meet rule"}</p>)}
      </details>
    </section>
  );
}

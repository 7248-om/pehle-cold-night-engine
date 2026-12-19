import React, { useMemo, useState } from "react";
import { buildFarmSuggestions, loadFarmObservations, SAMPLE_OBSERVATION } from "../farmSuggestions.js";
import { useLang } from "../langContext.jsx";
import { Button } from "../ui/index.jsx";

function storage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export default function FarmSuggestions({ farmId, fields, currentNight, refreshKey = 0 }) {
  const { lang } = useLang();
  const code = lang === "en" ? "en" : "hi";
  const say = (en, hi) => lang === "en" ? en : hi;
  const [sampleOn, setSampleOn] = useState(false);

  const history = useMemo(() => {
    const saved = loadFarmObservations(storage(), farmId);
    return sampleOn && farmId === SAMPLE_OBSERVATION.farm_id
      ? [...saved, SAMPLE_OBSERVATION]
      : saved;
  }, [farmId, sampleOn, refreshKey]);

  const result = useMemo(
    () => buildFarmSuggestions(farmId, fields, history, currentNight),
    [farmId, fields, history, currentNight]
  );

  return <section className="card stack" aria-labelledby="fs-title" data-testid="farm-suggestions">
    <div>
      <h3 id="fs-title">{say("Notes from earlier nights on this farm", "इस खेत की पिछली रातों के अवलोकन")}</h3>
      <p className="small muted" role="status" data-testid="farm-suggestions-note">
        {code === "en" ? result.baseline_note_en : result.baseline_note_hi}
      </p>
    </div>

    {result.has_history && (
      <ul className="fs-list">
        {result.suggestions.map(item => (
          <li key={`${item.night}-${item.field_id}`} data-observation={item.observation}>
            <div>
              <strong>{say(`Field ${item.field_id}`, `खेत ${item.field_id}`)}</strong>{" "}
              <span className="tag">{item.night}</span>
              {item.simulated && <span className="tag">{say("Simulated sample", "उदाहरण डेटा")}</span>}
            </div>
            <p className="small">{code === "en" ? item.text_en : item.text_hi}</p>
          </li>
        ))}
      </ul>
    )}

    <div className="fc-actions">
      <Button
        type="button"
        onClick={() => setSampleOn(on => !on)}
        data-testid="toggle-sample-observation"
      >
        {sampleOn
          ? say("Hide sample past observation", "उदाहरण अवलोकन हटाएँ")
          : say("Preview with sample past observation (simulated)", "उदाहरण पिछले अवलोकन के साथ देखें")}
      </Button>
      <span className="small muted">
        {say("Crop thresholds stay unchanged.", "फसल की तापमान सीमा नहीं बदलती।")}
      </span>
    </div>
  </section>;
}

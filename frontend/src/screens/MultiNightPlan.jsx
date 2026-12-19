import React, { useEffect, useState } from "react";
import { fetchMultiNight } from "../apiClient.js";
import { DEFAULT_NIGHTS, NIGHT_CHOICES, nightCards } from "../multiNight.js";
import { skippedExplanationText } from "../farmCompare.js";
import { money } from "../fieldPlan.js";
import { useLang } from "../langContext.jsx";
import { Skeleton } from "../ui/index.jsx";

const ACTIONS = { irrigate: { en: "pump", hi: "पंप" }, cover: { en: "cover", hi: "ढकें" } };

export default function MultiNightPlan({ runId, crewHours, pumpHours, conservative }) {
  const { lang } = useLang();
  const code = lang === "en" ? "en" : "hi";
  const say = (en, hi) => lang === "en" ? en : hi;
  const [selected, setSelected] = useState(DEFAULT_NIGHTS);
  const [state, setState] = useState({});

  useEffect(() => {
    if (!runId || !selected.length) return;
    let current = true;
    setState(prev => ({ data: prev.data }));
    fetchMultiNight(runId, { nights: selected, crewHours, pumpHours, conservative })
      .then(data => { if (current) setState({ data }); })
      .catch(error => { if (current) setState({ error }); });
    return () => { current = false; };
  }, [runId, selected, crewHours, pumpHours, conservative]);

  const toggleNight = id => {
    setSelected(prev => {
      if (prev.includes(id)) return prev.length > 1 ? prev.filter(n => n !== id) : prev;
      return [...prev, id].sort();
    });
  };

  const { data, error } = state;
  const cards = nightCards(data, code);

  return <section className="stack" aria-labelledby="mn-title" data-testid="multi-night-plan">
    <div>
      <h3 id="mn-title">{say("Compare dated forecasts for this farm", "इस खेत की अलग-अलग रातों की तुलना")}</h3>
      <p className="small muted">{say(
        "Each night uses its own task list and resource pool. Missing forecast data is shown explicitly.",
        "हर रात के काम और संसाधन अलग रहते हैं। पूर्वानुमान न होने पर वह साफ़ दिखाया जाता है।"
      )}</p>
    </div>

    <div className="mn-checks" role="group" aria-label={say("Choose nights to compare", "तुलना के लिए रातें चुनें")}>
      {NIGHT_CHOICES.map(choice => (
        <label key={choice.id}>
          <input
            type="checkbox"
            checked={selected.includes(choice.id)}
            onChange={() => toggleNight(choice.id)}
            data-testid={`mn-check-${choice.id}`}
          />
          <span>{code === "en" ? choice.labelEn : choice.labelHi}</span>
        </label>
      ))}
    </div>

    {error && <p role="alert">{say("Multi-night comparison unavailable: ", "कई रातों की तुलना उपलब्ध नहीं: ")}{error.message}</p>}
    {!data && !error && <div role="status"><Skeleton blocks={2} /></div>}

    {data && (
      <>
        <div className="mn-grid">
          {cards.map(card => (
            <article key={card.night} className="card mn-card" data-status={card.status} data-night={card.night}>
              <h4>{card.night}</h4>
              {card.missing ? (
                <>
                  <span className="tag">{say("Missing forecast", "पूर्वानुमान नहीं")}</span>
                  <p role="status">{card.missingMessage}</p>
                </>
              ) : (
                <>
                  <p className="small muted">
                    {say("Source", "स्रोत")}: {card.source} · {card.fieldsAtRisk}{" "}
                    {say("field(s) at risk", "खेत जोखिम में")}
                  </p>
                  {card.tasks.length ? (
                    <ul>
                      {card.tasks.map(t => (
                        <li key={`${card.night}-${t.field_id}`}>
                          <strong>{t.field_id}</strong> · {ACTIONS[t.action]?.[code] ?? t.action} ({t.crew_h}h {say("crew", "काम")}, {t.pump_h}h {say("pump", "पंप")})
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{say("No tasks scheduled for this night.", "इस रात कोई काम तय नहीं है।")}</p>
                  )}
                  <p className="small muted">
                    {say("Crew", "काम")}: {card.crewH} h · {say("Pump", "पंप")}: {card.pumpH} h ·{" "}
                    {say("Illustrative benefit", "अनुमानित लाभ")}: {money(card.benefitInr)}
                  </p>
                  {card.skipped.length > 0 && (
                    <div className="small muted">
                      {card.skipped.map(s => (
                        <p key={`${card.night}-skip-${s.field_id}`}>{skippedExplanationText(s, code)}</p>
                      ))}
                    </div>
                  )}
                </>
              )}
            </article>
          ))}
        </div>
        <div className="small muted">{(data.assumptions ?? []).map(a => <p key={a}>{a}</p>)}</div>
      </>
    )}
  </section>;
}

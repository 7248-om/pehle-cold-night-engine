import React from "react";
import catalogue from "../../../backend/data/crops.json";
import { AudienceTag, Disclosure, EmptyState, Button, Kpi, Section, TimingChip } from "../ui/index.jsx";
import CutoffLadder from "../CutoffLadder.jsx";
import Counterfactual from "../Counterfactual.jsx";
import WhatIfCutoffs from "../WhatIfCutoffs.jsx";
import CropCompare from "../CropCompare.jsx";
import WarmNight from "../WarmNight.jsx";
import CropEvidence from "../CropEvidence.jsx";
import RevisionDiff from "../RevisionDiff.jsx";
import ForecastBandChart from "../ForecastBandChart.jsx";
import GlossaryTerm from "../GlossaryTerm.jsx";
import FarmerPicker from "./FarmerPicker.jsx";
import { useCaptures } from "../useCaptures.js";
import { formatIst, percent } from "../format.js";

function DecisionDetail({ d, glossary }) {
  return (
    <article className="decision-detail" aria-label={`${d.audience} rule`}>
      <div className="decision-top">
        <AudienceTag audience={d.audience} />
        <TimingChip timing={d.timing_state} />
      </div>
      <p className="score-row">
        <span>Score <strong>{percent(d.p_event)}</strong></span>
        <span>Cutoff C/L <strong>{percent(d.threshold)}</strong> ({d.cost_weight}/{d.loss_weight})</span>
        <span>Basis {d.basis === "zone_air" ? "zone air" : d.basis}</span>
      </p>
      <p><strong>Decision time:</strong> {d.first_crossing ? formatIst(d.first_crossing) : "No crossing yet"}</p>
      {d.action_window && (
        <p>
          <strong>{glossary ? <GlossaryTerm term="action window">Action window</GlossaryTerm> : "Action window"}:</strong>{" "}
          {formatIst(d.action_window.start)} → {formatIst(d.action_window.end)}<br />{d.action_window.action}
        </p>
      )}
      <p className="reason">
        {d.crossing_reason || d.reason}
        {d.sensitivity_note && <><br />{d.sensitivity_note}</>}
      </p>
    </article>
  );
}

export default function ForecastScreen({ runId, forecast, previous, farmerId, onFarmer, practice, tickKey, onFirstForecast }) {
  const captures = useCaptures(runId, farmerId, forecast, Boolean(forecast));
  const firstWindow = forecast?.decisions?.find(d => d.action_window)?.audience ?? null;
  return (
    <>
      <div className="screen-head">
        <div>
          <h2>Forecast &amp; <GlossaryTerm term="cost-loss">cost-loss</GlossaryTerm> cutoffs</h2>
          <p>Why each audience acts when it does. One rule for everyone: act when the score is above the cutoff.</p>
        </div>
        <FarmerPicker value={farmerId} onChange={onFarmer} />
      </div>

      {!forecast ? (
        <Section title="Forecast not available yet">
          <EmptyState title="Forecast unavailable at this replay time"
            action={<Button variant="primary" onClick={onFirstForecast}>Go to 21:00</Button>}>
            <p>Move to 21:00 IST or later to see the shared band and when each audience crosses its cutoff.</p>
          </EmptyState>
        </Section>
      ) : (
        <>
          <Section id="ladder" title="Cutoff ladder" eyebrow="Same forecast · three cutoffs"
            description="Each bar is 0–100%. The black line is the audience’s cutoff (cost of acting ÷ loss if you don’t). Dots are the score at each forecast capture so far.">
            <div data-story-focus="ladder"><CutoffLadder captures={captures} /></div>
          </Section>

          <Section id="now" title={`At ${formatIst(forecast.as_of).split(" · ")[1]}`}>
            <dl className="stats">
              <Kpi label="Crop risk level" value={forecast.risk_level} sub={forecast.strong_disagreement ? "Strong model disagreement" : "Models broadly agree"} />
              <Kpi label="Crop screening score" value={percent(forecast.p_event)} sub={`Zone air score ${percent(forecast.zone_p_event)}`} />
              <Kpi label="Crop & stage" value={forecast.crop} sub={`${forecast.stage.replaceAll("_", " ")} · boundary ${forecast.damage_threshold_c}°C`} />
            </dl>
            <p className="small muted">
              These scores describe <GlossaryTerm term="model agreement">model agreement</GlossaryTerm> in a simulation.
              They are not calibrated frost probabilities.{" "}
              {practice ? "This practice run starts with ten scripted alerts." : "The phone and dashboard receive alerts only when a farmer’s rule triggers."}
            </p>
            <div className="decision-grid">
              {forecast.decisions.map(d => <DecisionDetail key={d.audience} d={d} glossary={d.audience === firstWindow} />)}
            </div>
          </Section>

          <RevisionDiff previous={previous} current={forecast} />
          <div className="card"><ForecastBandChart data={forecast} /></div>
          <Counterfactual forecast={forecast} />

          <Disclosure summary="Explore further: what-if cutoffs, other crops, a mild night, crop evidence">
            <div className="stack">
              <WhatIfCutoffs runId={runId} farmerId={farmerId} current={forecast} />
              <CropCompare runId={runId} asOf={forecast.as_of} />
              <WarmNight />
              <CropEvidence key={farmerId + tickKey} data={forecast}
                rule={catalogue.crops.find(r => r.crop === forecast.crop && r.stage === forecast.stage)} />
            </div>
          </Disclosure>
        </>
      )}

      <Disclosure summary={`Crop screening references (${catalogue.crops.length} crops)`}>
        <p className="small muted">{catalogue._notice}</p>
        <ul className="small">
          {catalogue.crops.map(rule => (
            <li key={rule.crop}>
              <strong>{rule.crop} · {rule.stage.replaceAll("_", " ")}</strong> — {rule.damage_threshold_c}°C (
              {rule.is_demo_placeholder ? "Demo placeholder" : "Reference boundary"}) ·{" "}
              <a href={rule.source} target="_blank" rel="noreferrer">View source</a>
            </li>
          ))}
        </ul>
      </Disclosure>
    </>
  );
}

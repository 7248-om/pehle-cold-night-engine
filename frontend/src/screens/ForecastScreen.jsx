import React from "react";
import LiveWeather from "../LiveWeather.jsx";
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
import { formatTime12 } from "../copy.js";
import { percent } from "../format.js";
import { useLang } from "../langContext.jsx";

function DecisionDetail({ d, glossary }) {
  return (
    <article className="decision-detail" aria-label={`${d.audience} rule`}>
      <div className="decision-top">
        <AudienceTag audience={d.audience} />
        <TimingChip timing={d.timing_state} />
      </div>
      <p className="score-row">
        <span>Score <strong>{percent(d.p_event)}</strong></span>
        <span>Danger level <strong>{percent(d.threshold)}</strong> ({d.cost_weight}/{d.loss_weight})</span>
        <span>Basis {d.basis}</span>
      </p>
      <p><strong>Decision time:</strong> {d.first_crossing ? formatTime12(d.first_crossing) : "No crossing yet"}</p>
      {d.action_window && (
        <p>
          <strong>{glossary ? <GlossaryTerm term="action window">Action window</GlossaryTerm> : "Action window"}:</strong>{" "}
          {formatTime12(d.action_window.start)} – {formatTime12(d.action_window.end)}<br />{d.action_window.action}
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
  const { t } = useLang();
  const captures = useCaptures(runId, farmerId, forecast, Boolean(forecast));
  const firstWindow = forecast?.decisions?.find(d => d.action_window)?.audience ?? null;
  return (
    <>
      <div className="screen-head">
        <div>
          <h2>{t("forecastTitle")}</h2>
          <p>{t("forecastSub")}</p>
        </div>
        <FarmerPicker value={farmerId} onChange={onFarmer} />
      </div>

      {!forecast ? (
        <Section title="Report not available yet">
          <EmptyState title="Unavailable at this time"
            action={<Button variant="primary" onClick={onFirstForecast}>Go to 9:00 PM</Button>}>
            <p>Move to 9:00 PM or later to see weather reports and danger levels.</p>
          </EmptyState>
        </Section>
      ) : (
        <>
          <div className="plain-box">
            <strong>In plain words:</strong> Weather reports do not always agree.
            The alert goes out when the share of reports showing frost passes the danger level for that crop.
          </div>

          <Counterfactual runId={runId} forecast={forecast} />

          <Section id="ladder" title="Danger level ladder" eyebrow="One danger level for this crop"
            description="The bar is 0–100%. The black line is the danger level. Dots show how weather reports changed tonight.">
            <div data-story-focus="ladder"><CutoffLadder captures={captures} /></div>
          </Section>

          <Section id="now" title={`At ${formatTime12(forecast.as_of)}`}>
            <dl className="stats">
              <Kpi label="Crop risk level" value={forecast.risk_level} sub={forecast.strong_disagreement ? "Weather reports disagree" : "Weather reports agree"} />
              <Kpi label="Crop score" value={percent(forecast.p_event)} sub={`Zone air score ${percent(forecast.zone_p_event)}`} />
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
      <LiveWeather />
    </>
  );
}

import React from "react";
import {
  AUDIENCE_ACTION, AudienceTag, Button, EmptyState, Icon, Kpi, Meter, Section, StatusChip, TimingChip,
} from "../ui/index.jsx";
import NightTimeline from "../NightTimeline.jsx";
import { journeySteps, overviewKpis } from "../journey.js";
import { clockIst, percent } from "../format.js";

const GO = { farmer: ["farmer", "Open farmer phone"], shelter: ["dispatch", "Open shelter plan"], volunteer: ["dispatch", "Open dispatch"] };
const STEP_STATE = { done: ["done", "Done"], active: ["open", "Open"], attention: ["attention", "Needs follow-up"], waiting: ["waiting", "Waiting"] };

function DecisionCard({ d, onGo, busy, readOnly }) {
  const [tab, label] = GO[d.audience];
  const open = d.timing_state === "OPEN";
  return (
    <article className="decision" data-open={open ? "true" : undefined} aria-label={`${d.audience} decision`}>
      <div className="decision-top">
        <AudienceTag audience={d.audience} size={20} />
        <TimingChip timing={d.timing_state} />
      </div>
      <p className="decision-action">{AUDIENCE_ACTION[d.audience]}</p>
      <Meter value={d.p_event} cutoff={d.threshold} audience={d.audience}
        label={`Score ${percent(d.p_event)} against cutoff ${percent(d.threshold)}`} />
      <div className="decision-numbers">
        <span>Score <strong>{percent(d.p_event)}</strong></span>
        <span>Cutoff <strong>{percent(d.threshold)}</strong></span>
      </div>
      <p className="decision-when">
        {d.first_crossing ? <>First trigger <strong>{clockIst(d.first_crossing)} IST</strong></> : "Not above its cutoff yet"}
      </p>
      <Button variant={open ? "primary" : "secondary"} disabled={busy || readOnly} onClick={() => onGo(tab)}>
        {label} <Icon name="arrow" size={16} />
      </Button>
    </article>
  );
}

export default function OverviewScreen({ forecast, dashboard, dispatch, practice, atEnd, busy, onGo, onFirstForecast }) {
  if (!forecast) {
    return (
      <Section title="Before the first forecast">
        <EmptyState title="The first forecast arrives at 21:00 IST"
          action={<Button variant="primary" onClick={onFirstForecast}>Go to 21:00</Button>}>
          <p>Nothing has been decided yet. Move the clock forward to see who acts first.</p>
        </EmptyState>
      </Section>
    );
  }
  const k = overviewKpis({ forecast, dashboard, dispatch });
  const steps = journeySteps({ forecast, dashboard, dispatch, atEnd });
  return (
    <>
      <Section tone="night" className="hero" eyebrow={`${clockIst(forecast.as_of)} IST · Simulated night`}
        title="Who needs to act before dawn?" id="decisions">
        <p className="lede">
          One shared forecast, three different cutoffs. Each action starts when the score is above its own cutoff,
          so the farmer, shelter and volunteers act at different times.
        </p>
        <div className="decision-cards" data-story-focus="decisions">
          {forecast.decisions.map(d => (
            <DecisionCard key={d.audience} d={d} onGo={onGo} busy={busy} readOnly={forecast.read_only} />
          ))}
        </div>
      </Section>

      <Section title="The night, step by step" id="journey"
        description="Each step turns on from data in this replay. Nothing here is a real message or delivery.">
        <ol className="journey">
          {steps.map((s, i) => {
            const [state, label] = STEP_STATE[s.state];
            return (
              <li key={s.id} data-state={s.state}>
                <StatusChip state={state}>{label}</StatusChip>
                <span className="step-label">{i + 1}. {s.label}</span>
                <span className="step-detail">{s.detail}</span>
              </li>
            );
          })}
        </ol>
      </Section>

      {!practice && dashboard && (
        <Section title="Right now" id="kpis">
          <dl className="kpis">
            <Kpi label="Farmers confirmed" value={`${k.confirmed} of ${k.sent}`} sub="tapped Done on the alert" />
            <Kpi label="Flagged for a call" value={k.flagged} sub="no reply after the reminder" tone={k.flagged ? "attention" : undefined} />
            {k.blankets && <Kpi label="Blankets covered" value={`${k.blankets.covered} of ${k.blankets.needed}`}
              sub={`${k.blankets.unmet} still needed`} tone={k.blankets.unmet ? "attention" : undefined} />}
            {k.bundles && <Kpi label="Bundles reserved" value={`${k.bundles.reserved} of ${k.bundles.total}`} sub="by a volunteer" />}
          </dl>
        </Section>
      )}

      {!practice && <NightTimeline forecast={forecast} dashboard={dashboard} dispatch={dispatch} />}
    </>
  );
}

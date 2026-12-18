import React from "react";
import {
  AudienceTag, Button, Disclosure, EmptyState, Icon, Kpi, Meter, Section, StatusChip, TimingChip,
  audienceActionLabel,
} from "../ui/index.jsx";
import NightTimeline from "../NightTimeline.jsx";
import { journeySteps, overviewKpis } from "../journey.js";
import { formatTime12 } from "../copy.js";
import { percent } from "../format.js";
import { useLang } from "../langContext.jsx";

const GO_TAB = { farmer: ["farmer", "openMessage"], shelter: ["dispatch", "openHelp"], volunteer: ["dispatch", "sendHelpBtn"] };
const WHY_KEY = { farmer: "whyFarmer", shelter: "whyShelter", volunteer: "whyVolunteer" };
const STEP_STATE = {
  done: ["done", "stepDone"],
  active: ["open", "stepOpen"],
  attention: ["attention", "stepAttention"],
  waiting: ["waiting", "stepWaiting"],
};

function DecisionCard({ d, onGo, busy, readOnly }) {
  const { lang, t } = useLang();
  const [tab, ctaKey] = GO_TAB[d.audience];
  const open = d.timing_state === "OPEN";
  return (
    <article className="decision" data-open={open ? "true" : undefined} aria-label={`${d.audience} decision`}>
      <div className="decision-top">
        <AudienceTag audience={d.audience} size={20} />
        <TimingChip timing={d.timing_state} />
      </div>
      <p className="decision-action">{audienceActionLabel(d.audience, lang)}</p>
      <p className="decision-why">{t(WHY_KEY[d.audience])}</p>
      <p className="decision-when">
        {d.first_crossing ? t("startedAt", { time: formatTime12(d.first_crossing) }) : t("notNeededYet")}
      </p>
      <div className="decision-meter-box">
        <Meter value={d.p_event} cutoff={d.threshold} audience={d.audience}
          label={`${t("scoreWord")} ${percent(d.p_event)} / ${t("dangerLevelWord")} ${percent(d.threshold)}`} />
        <div className="decision-numbers">
          <span>{t("scoreWord")} <strong>{percent(d.p_event)}</strong></span>
          <span>{t("dangerLevelWord")} <strong>{percent(d.threshold)}</strong></span>
        </div>
      </div>
      <Button variant={open ? "primary" : "secondary"} disabled={busy || readOnly} onClick={() => onGo(tab)}>
        {t(ctaKey)} <Icon name="arrow" size={16} />
      </Button>
    </article>
  );
}

export default function OverviewScreen({ forecast, dashboard, dispatch, practice, atEnd, busy, onGo, onFirstForecast }) {
  const { t } = useLang();
  if (!forecast) {
    return (
      <Section title={t("beforeFirstReport")}>
        <EmptyState title={t("firstReportAt9")}
          action={<Button variant="primary" onClick={onFirstForecast}>{t("goTo9pm")}</Button>}>
          <p>{t("noFrostYet")}</p>
        </EmptyState>
      </Section>
    );
  }
  const k = overviewKpis({ forecast, dashboard, dispatch });
  const steps = journeySteps({ forecast, dashboard, dispatch, atEnd });
  const farmerOpen = forecast.decisions.some(d => d.audience === "farmer" && d.timing_state === "OPEN");
  return (
    <>
      <Section tone="night" className="hero" eyebrow={t("overviewEyebrow", { time: formatTime12(forecast.as_of) })}
        title={t("overviewTitle")} id="decisions">
        <p className="lede">{t("overviewLede")}</p>
        {farmerOpen && !forecast.read_only && (
          <div className="hero-farmer-cta">
            <div>
              <strong>{t("farmerCtaTitle")}</strong>
              <span>{t("farmerCtaBody")}</span>
            </div>
            <Button variant="primary" className="btn-lg" disabled={busy} onClick={() => onGo("farmer")}>
              {t("openMessage")} <Icon name="arrow" size={18} />
            </Button>
          </div>
        )}
        <div className="decision-cards" data-story-focus="decisions">
          {forecast.decisions.map(d => (
            <DecisionCard key={d.audience} d={d} onGo={onGo} busy={busy} readOnly={forecast.read_only} />
          ))}
        </div>
      </Section>

      {!practice && dashboard && (
        <Section title={t("villageNowTitle")} id="kpis">
          <dl className="kpis">
            <Kpi label={t("kpiReplied")} value={`${k.confirmed} / ${k.sent}`} sub={t("kpiTappedDone")} />
            <Kpi label={t("kpiNeedCall")} value={k.flagged} sub={t("kpiNoReply")} tone={k.flagged ? "attention" : undefined} />
            {k.blankets && <Kpi label={t("kpiBlankets")} value={`${k.blankets.covered} / ${k.blankets.needed}`}
              sub={t("kpiStillNeeded", { n: k.blankets.unmet })} tone={k.blankets.unmet ? "attention" : undefined} />}
            {k.bundles && <Kpi label={t("kpiHelpWay")} value={`${k.bundles.reserved} / ${k.bundles.total}`} sub={t("kpiBundles")} />}
          </dl>
        </Section>
      )}

      <Disclosure summary={t("overviewDetails")}>
        <div className="stack">
          <ol className="journey" id="journey">
            {steps.map((s, i) => {
              const [state, labelKey] = STEP_STATE[s.state];
              return (
                <li key={s.id} data-state={s.state}>
                  <StatusChip state={state}>{t(labelKey)}</StatusChip>
                  <span className="step-label">{i + 1}. {s.label}</span>
                  <span className="step-detail">{s.detail}</span>
                </li>
              );
            })}
          </ol>
          {!practice && <NightTimeline forecast={forecast} dashboard={dashboard} dispatch={dispatch} />}
        </div>
      </Disclosure>
    </>
  );
}

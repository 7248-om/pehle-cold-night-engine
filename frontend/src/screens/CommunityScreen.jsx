import React from "react";
import NextActions from "../NextActions.jsx";
import CallList from "../CallList.jsx";
import CommunityDashboard from "../CommunityDashboard.jsx";
import { label, LABELS } from "../coordLabels.js";
import { EmptyState, Kpi, Section, Skeleton } from "../ui/index.jsx";
import { formatTime12 } from "../copy.js";
import { useLang } from "../langContext.jsx";

export default function CommunityScreen({ dashboard, forecast, practice, loading, lang, onLang, asOf }) {
  const { t } = useLang();
  const sent = dashboard ? (dashboard.sent_total ?? dashboard.total ?? 0) : 0;
  const flagged = dashboard?.follow_up?.filter(r => r.status === "FLAGGED").length ?? 0;
  const say = (key, vars) => label(lang, key, vars);
  const pct = sent ? Math.round((dashboard.confirmed / sent) * 100) : 0;
  return (
    <>
      <div className="screen-head">
        <div>
          <h2>{t("communityTitle")}</h2>
          <p>{t("communitySub")}</p>
        </div>
        {dashboard && (
          <div className="coord-lang">
            <button type="button" className="btn" aria-pressed={lang === "hi"} onClick={() => onLang(lang === "hi" ? "en" : "hi")}
              lang={lang === "hi" ? "en" : "hi"}>{LABELS[lang].toggle}</button>
            {lang === "hi" && <small lang="hi">{LABELS.hi.draftNote}</small>}
          </div>
        )}
      </div>

      {!dashboard ? (
        loading ? <Skeleton /> : (
          <Section title="Nothing to coordinate yet">
            <EmptyState title="Unavailable for this replay time"><p>The dashboard fills in once alerts go out at 21:00 IST.</p></EmptyState>
          </Section>
        )
      ) : (
        <>
          <Section title={say("confirmations")} id="confirmations">
            <div className="confirm-summary">
              <div className="ring" style={{ "--pct": pct }} role="img" aria-label={`${dashboard.confirmed} of ${sent} confirmed`}>
                <span>{pct}%</span>
              </div>
              <dl className="kpis">
                <Kpi label={say("kpiConfirmed")} value={say("kpiConfirmedOf", { n: dashboard.confirmed, m: sent })} sub={say("kpiConfirmedSub")} />
                <Kpi label={say("kpiWaiting")} value={sent - dashboard.confirmed} sub={say("kpiWaitingSub")} />
                <Kpi label={say("kpiFlagged")} value={flagged} tone={flagged ? "attention" : undefined} sub={say("kpiFlaggedSub")} />
              </dl>
            </div>
            {dashboard.forecast_driven && <p className="small muted">{say("screened", { n: dashboard.community_size, m: dashboard.community_size - dashboard.total })}</p>}
          </Section>
          {!practice && (
            <div className="stack" data-story-focus="follow-up">
              <CallList dashboard={dashboard} asOf={asOf ?? formatTime12(forecast?.as_of)} lang={lang} />
              <NextActions dashboard={dashboard} lang={lang} />
            </div>
          )}
          <CommunityDashboard data={dashboard} lang={lang} />
        </>
      )}
    </>
  );
}

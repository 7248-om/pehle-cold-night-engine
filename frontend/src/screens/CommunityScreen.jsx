import React from "react";
import NextActions from "../NextActions.jsx";
import CallList from "../CallList.jsx";
import CommunityDashboard from "../CommunityDashboard.jsx";
import { LABELS } from "../coordLabels.js";
import { EmptyState, Kpi, Section, Skeleton } from "../ui/index.jsx";
import { formatTime12 } from "../copy.js";
import { useLang } from "../langContext.jsx";

export default function CommunityScreen({ dashboard, dispatch, forecast, practice, loading, lang, onLang, asOf }) {
  const { t } = useLang();
  const sent = dashboard ? (dashboard.sent_total ?? dashboard.total ?? 0) : 0;
  const flagged = dashboard?.follow_up?.filter(r => r.status === "FLAGGED").length ?? 0;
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
          <Section title="Confirmations" id="confirmations">
            <div className="confirm-summary">
              <div className="ring" style={{ "--pct": pct }} role="img" aria-label={`${dashboard.confirmed} of ${sent} confirmed`}>
                <span>{pct}%</span>
              </div>
              <dl className="kpis">
                <Kpi label="Confirmed" value={`${dashboard.confirmed} of ${sent}`} sub="tapped Done" />
                <Kpi label="Still waiting" value={sent - dashboard.confirmed} sub="no Done yet" />
                <Kpi label="Flagged for a call" value={flagged} tone={flagged ? "attention" : undefined} sub="after the reminder" />
              </dl>
            </div>
          </Section>
          {!practice && (
            <div className="grid-2" data-story-focus="follow-up">
              <NextActions dashboard={dashboard} dispatch={dispatch} forecast={forecast} lang={lang} />
              <CallList dashboard={dashboard} dispatch={dispatch} asOf={asOf ?? formatTime12(forecast?.as_of)} lang={lang} />
            </div>
          )}
          <CommunityDashboard data={dashboard} lang={lang} />
        </>
      )}
    </>
  );
}

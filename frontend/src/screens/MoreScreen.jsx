import React from "react";
import { Button, Icon, Section, StatusChip } from "../ui/index.jsx";
import { LangToggle, useLang } from "../langContext.jsx";

export default function MoreScreen({
  dashboard, dispatch, onGo, storyOn, onToggleStory, onOpenDemo,
}) {
  const { t } = useLang();
  const sent = dashboard ? (dashboard.sent_total ?? dashboard.total ?? 0) : 0;
  const confirmed = dashboard?.confirmed ?? 0;
  const flagged = dashboard?.follow_up?.filter(r => r.status === "FLAGGED").length ?? 0;
  const openBundles = dispatch?.bundles?.filter(b => b.status === "available").length ?? 0;

  return (
    <div className="stack">
      <div className="screen-head">
        <div>
          <h2>{t("moreTitle")}</h2>
          <p>{t("moreSub")}</p>
        </div>
      </div>

      <Section title={t("languageTitle")} description={t("languageHint")}>
        <LangToggle />
      </Section>

      <Section title={t("officialsSection")}>
        <div className="more-grid">
          <button type="button" className="more-card" onClick={() => onGo("community")}>
            <div className="more-card-top">
              <Icon name="community" size={22} />
              {flagged > 0 && <StatusChip state="attention">{t("cardNeedCall", { n: flagged })}</StatusChip>}
            </div>
            <strong>{t("cardVillage")}</strong>
            <span>{dashboard ? t("cardVillageCount", { confirmed, total: sent }) : t("cardVillageSub")}</span>
          </button>

          <button type="button" className="more-card" onClick={() => onGo("dispatch")}>
            <div className="more-card-top">
              <Icon name="dispatch" size={22} />
              {dispatch && <StatusChip state={openBundles > 0 ? "open" : "waiting"}>{t("cardOpenCount", { n: openBundles })}</StatusChip>}
            </div>
            <strong>{t("cardDispatch")}</strong>
            <span>{t("cardDispatchSub")}</span>
          </button>

          <button type="button" className="more-card" onClick={() => onGo("forecast")}>
            <div className="more-card-top">
              <Icon name="forecast" size={22} />
            </div>
            <strong>{t("cardForecast")}</strong>
            <span>{t("cardForecastSub")}</span>
          </button>

          <button type="button" className="more-card" onClick={() => onGo("report")}>
            <div className="more-card-top">
              <Icon name="report" size={22} />
            </div>
            <strong>{t("cardReport")}</strong>
            <span>{t("cardReportSub")}</span>
          </button>
        </div>
      </Section>

      <Section title={t("demoToolsSection")}>
        <div className="more-actions">
          <Button variant="secondary" onClick={onToggleStory}>
            <Icon name="play" size={16} /> {storyOn ? t("stopTour") : t("startTour")}
          </Button>
          <Button variant="secondary" onClick={onOpenDemo}>
            <span aria-hidden="true">⚙</span> {t("openDemoControls")}
          </Button>
        </div>
        <p className="small muted" style={{ margin: "0.75rem 0 0" }}>
          <Icon name="info" size={14} /> {t("demoNote")}
        </p>
      </Section>
    </div>
  );
}

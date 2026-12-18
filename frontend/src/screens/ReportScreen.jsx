import React from "react";
import DawnReport from "../DawnReport.jsx";
import NightTimeline from "../NightTimeline.jsx";
import { Button, EmptyState, Section } from "../ui/index.jsx";
import { useLang } from "../langContext.jsx";

export default function ReportScreen({ forecast, dashboard, dispatch, practice, atEnd, onDawn, busy }) {
  const { t } = useLang();
  const ready = atEnd && !practice && forecast && dashboard && dispatch;
  return (
    <>
      <div className="screen-head">
        <div>
          <h2>{t("reportTitle")}</h2>
          <p>{t("reportSub")}</p>
        </div>
      </div>
      {ready ? (
        <div data-story-focus="report"><DawnReport forecast={forecast} dashboard={dashboard} dispatch={dispatch} /></div>
      ) : (
        <Section title="Not written yet">
          <EmptyState icon="report" title={practice ? "Practice mode has no morning report" : "Report is ready at 5:00 AM"}
            action={!practice && <Button variant="primary" disabled={busy} onClick={onDawn}>Go to 5:00 AM</Button>}>
            <p>{practice ? "Switch Alerts to Forecast-based in Demo controls to see the full night." : "The timeline below shows tonight so far."}</p>
          </EmptyState>
        </Section>
      )}
      {!practice && forecast && <NightTimeline forecast={forecast} dashboard={dashboard} dispatch={dispatch} />}
    </>
  );
}

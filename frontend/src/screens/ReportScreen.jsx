import React from "react";
import DawnReport from "../DawnReport.jsx";
import NightTimeline from "../NightTimeline.jsx";
import { Button, EmptyState, Section } from "../ui/index.jsx";

export default function ReportScreen({ forecast, dashboard, dispatch, practice, atEnd, onDawn, busy }) {
  const ready = atEnd && !practice && forecast && dashboard && dispatch;
  return (
    <>
      <div className="screen-head">
        <div>
          <h2>Dawn report</h2>
          <p>What this replay recorded overnight, and what a real pilot would still have to measure.</p>
        </div>
      </div>
      {ready ? (
        <div data-story-focus="report"><DawnReport forecast={forecast} dashboard={dashboard} dispatch={dispatch} /></div>
      ) : (
        <Section title="Not written yet">
          <EmptyState icon="report" title={practice ? "Scripted practice has no dawn report" : "The report is written at 05:00 IST"}
            action={!practice && <Button variant="primary" disabled={busy} onClick={onDawn}>Go to 05:00</Button>}>
            <p>{practice ? "Switch Alerts to Forecast-driven to replay the full night." : "The timeline below shows the night so far."}</p>
          </EmptyState>
        </Section>
      )}
      {!practice && forecast && <NightTimeline forecast={forecast} dashboard={dashboard} dispatch={dispatch} />}
    </>
  );
}

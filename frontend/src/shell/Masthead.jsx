import React, { useEffect, useRef, useState } from "react";
import { AudienceTag, Button, Icon } from "../ui/index.jsx";
import { REPLAY_TICKS } from "../replayConfig.js";
import { freshness } from "../serviceNotice.js";
import { nightProgress } from "../sky.js";
import { formatTime12 } from "../copy.js";
import { LangToggle, useLang } from "../langContext.jsx";

const AXIS = ["9 PM", "11 PM", "1 AM", "3 AM", "5 AM"];
const LANES = ["farmer", "shelter", "volunteer"];

function windowSpan(decision) {
  const w = decision?.action_window;
  if (!w) return null;
  const from = nightProgress(w.start) * 100;
  const to = nightProgress(w.end) * 100;
  return to > from ? { left: `${from}%`, width: `${to - from}%` } : null;
}

// Compact single-bar header with language switch; demo controls live inside a collapsible drawer.
export default function Masthead({
  sky, practice, busy, loading, storyOn, onToggleStory, onReset, onScenario,
  tickIndex, onTick, decisions, drawerOpen, onToggleDrawer,
}) {
  const { lang, t } = useLang();
  const tick = REPLAY_TICKS[tickIndex];
  const nowPct = nightProgress(decisions?.as_of ?? tick.iso) * 100;
  const fresh = decisions ? freshness(decisions.age_minutes) : null;
  const [showLanes, setShowLanes] = useState(false);
  const chips = useRef(null);

  useEffect(() => {
    if (drawerOpen) {
      chips.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    }
  }, [tickIndex, drawerOpen]);

  const byAudience = Object.fromEntries((decisions?.decisions ?? []).map(d => [d.audience, d]));
  const displayClock = formatTime12(decisions?.as_of || tick.iso);

  return (
    <header className="masthead" style={{ "--sky-top": sky.top, "--sky-bottom": sky.bottom }}>
      <div className="wrap masthead-bar">
        <div className="brand">
          <span className="brand-mark"><Icon name="moon" size={20} /></span>
          <div className="brand-text">
            <h1>{lang === "en" ? "Pehle" : <><span lang="hi">पहले</span> · Pehle</>}</h1>
          </div>
          <span className="sim-badge" title={t("demoNote")}>
            <Icon name="info" size={13} /> {t("demoPill")}
          </span>
        </div>

        <div className="masthead-right">
          <LangToggle compact />
          <span className="clock-pill" aria-live="polite" data-testid="replay-clock" title={tick.short}>
            {loading ? `${tick.label}…` : displayClock}
          </span>
          <button
            type="button"
            className="demo-trigger"
            aria-expanded={drawerOpen}
            aria-controls="demo-drawer"
            onClick={onToggleDrawer}
          >
            <span aria-hidden="true">⚙</span> {t("demoBtn")}
          </button>
        </div>
      </div>

      {drawerOpen && (
        <div id="demo-drawer" className="demo-drawer" role="region" aria-label="Demo controls">
          <div className="wrap demo-drawer-inner">
            <div className="demo-drawer-row">
              <div className="clock-meta">
                <strong>{displayClock}</strong>
                <span>· {sky.phase}</span>
                {!loading && fresh && <> · {t("reportAge")} <span className="age" data-level={fresh.level}>{fresh.label}</span></>}
                {!loading && decisions?.forecast_at && <span>· {t("updatedAt", { time: formatTime12(decisions.forecast_at) })}</span>}
              </div>
              <div className="demo-actions">
                <label className="mode-select">
                  <span>{t("alertsLabel")}</span>
                  <select aria-label={t("alertsLabel")} value={practice ? "practice" : "forecast"} disabled={loading || busy}
                    onChange={e => onScenario(e.target.value)}>
                    <option value="forecast">{t("alertsForecast")}</option>
                    <option value="practice">{t("alertsPractice")}</option>
                  </select>
                </label>
                <Button aria-pressed={storyOn} aria-label="Story mode" onClick={onToggleStory}>
                  <Icon name="play" size={16} /> {storyOn ? t("storyOn") : t("storyTour")}
                </Button>
                <Button aria-label="Reset demo" onClick={onReset} disabled={loading || busy}>
                  <Icon name="retry" size={16} /> {t("resetDemo")}
                </Button>
              </div>
            </div>

            <div className="tick-row">
              <span className="tick-hint">{t("timeLabel")}</span>
              <button type="button" className="tick-step" aria-label="Earlier replay time" disabled={busy || tickIndex === 0}
                onClick={() => onTick(tickIndex - 1)}><Icon name="back" size={18} /></button>
              <div className="tick-chips" ref={chips} role="group" aria-label="Jump to replay time">
                {REPLAY_TICKS.slice(1).map((tItem, i) => (
                  <button key={tItem.iso} type="button" data-tick={tItem.chip} title={tItem.short} aria-pressed={tickIndex === i + 1}
                    disabled={busy} onClick={() => onTick(i + 1)}>{tItem.label}</button>
                ))}
              </div>
              <button type="button" className="tick-step" aria-label="Later replay time" disabled={busy || tickIndex === REPLAY_TICKS.length - 1}
                onClick={() => onTick(tickIndex + 1)}><Icon name="arrow" size={18} /></button>
              <button type="button" className="rail-toggle" aria-expanded={showLanes} onClick={() => setShowLanes(v => !v)}>
                {showLanes ? t("hideNightBars") : t("nightBars")}
              </button>
            </div>

            {showLanes && (
              <div className="rail" aria-hidden="true">
                <div className="rail-lanes">
                  {LANES.map(a => {
                    const span = windowSpan(byAudience[a]);
                    return (
                      <div className="rail-lane" data-audience={a} key={a}>
                        <AudienceTag audience={a} size={14} />
                        <div className="rail-track">
                          {span && <div className="rail-window" style={span} />}
                          <div className="rail-now" style={{ left: `${nowPct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="rail-axis"><div /><div className="rail-axis-track">{AXIS.map((lbl, i) => <span key={lbl} style={{ left: `${i * 25}%` }}>{lbl}</span>)}</div></div>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}

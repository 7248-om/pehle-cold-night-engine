import React, { useEffect, useRef } from "react";
import { AudienceTag, Button, Icon } from "../ui/index.jsx";
import { REPLAY_TICKS } from "../replayConfig.js";
import { freshness } from "../serviceNotice.js";
import { nightProgress } from "../sky.js";
import { formatIst } from "../format.js";

const AXIS = ["21:00", "23:00", "01:00", "03:00", "05:00"];
const LANES = ["farmer", "shelter", "volunteer"];

function windowSpan(decision) {
  const w = decision?.action_window;
  if (!w) return null;
  const from = nightProgress(w.start) * 100;
  const to = nightProgress(w.end) * 100;
  return to > from ? { left: `${from}%`, width: `${to - from}%` } : null;
}

// Header: brand, run controls, and the replay clock with three audience lanes.
export default function Masthead({
  sky, practice, busy, loading, deploymentLabel, storyOn, onToggleStory, onReset, onScenario,
  tickIndex, onTick, decisions,
}) {
  const tick = REPLAY_TICKS[tickIndex];
  const nowPct = nightProgress(decisions?.as_of ?? tick.iso) * 100;
  const fresh = decisions ? freshness(decisions.age_minutes) : null;
  const chips = useRef(null);
  // Keep the selected time visible when the chip row scrolls sideways on phones.
  useEffect(() => {
    chips.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [tickIndex]);
  const byAudience = Object.fromEntries((decisions?.decisions ?? []).map(d => [d.audience, d]));

  return (
    <header className="masthead" style={{ "--sky-top": sky.top, "--sky-bottom": sky.bottom }}>
      <div className="wrap masthead-top">
        <div className="brand">
          <span className="brand-mark"><Icon name="moon" size={24} /></span>
          <div>
            <h1>Pehle · <span lang="hi">पहले</span></h1>
            <p>One cold night in Khandauli. Three decisions before dawn.</p>
          </div>
        </div>
        <div className="masthead-actions">
          <span className="sim-badge" title="Simulated people, weather and messages">
            <Icon name="alert" size={14} /> {deploymentLabel}
          </span>
          <label className="mode-select">
            <span>Alerts</span>
            <select aria-label="Alerts" value={practice ? "practice" : "forecast"} disabled={loading || busy}
              onChange={e => onScenario(e.target.value)}>
              <option value="forecast">Forecast-driven</option>
              <option value="practice">Scripted practice</option>
            </select>
          </label>
          <Button aria-pressed={storyOn} aria-label="Story mode" onClick={onToggleStory}>
            <Icon name="play" size={16} /> {storyOn ? "Story on" : <>Story<span className="btn-label"> mode</span></>}
          </Button>
          <Button aria-label="Reset demo" onClick={onReset} disabled={loading || busy}>
            <Icon name="retry" size={16} /> Reset<span className="btn-label"> demo</span>
          </Button>
        </div>
      </div>

      <div className="wrap clock-rail">
        <div className="clock-head">
          <p className="clock-now" aria-live="polite" data-testid="replay-clock">
            {formatIst(decisions?.as_of || tick.iso)}
            <small>{sky.phase}</small>
          </p>
          <div className="clock-meta">
            {loading && <span className="updating" role="status"><span className="spinner" aria-hidden="true" /> Updating to {tick.chip}…</span>}
            {!loading && fresh && <>Data age <span className="age" data-level={fresh.level}>{fresh.label}</span></>}
            {!loading && decisions?.forecast_at && <span>· forecast captured {formatIst(decisions.forecast_at).split(" · ")[1]}</span>}
          </div>
        </div>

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
          <div className="rail-axis"><div /><div className="rail-axis-track">{AXIS.map((t, i) => <span key={t} style={{ left: `${i * 25}%` }}>{t}</span>)}</div></div>
        </div>

        <div className="tick-row">
          <button type="button" className="tick-step" aria-label="Earlier replay time" disabled={busy || tickIndex === 0}
            onClick={() => onTick(tickIndex - 1)}><Icon name="back" size={18} /></button>
          <div className="tick-chips" ref={chips} role="group" aria-label="Jump to replay time">
            {REPLAY_TICKS.slice(1).map((t, i) => (
              <button key={t.iso} type="button" title={t.short} aria-pressed={tickIndex === i + 1}
                disabled={busy} onClick={() => onTick(i + 1)}>{t.chip}</button>
            ))}
          </div>
          <button type="button" className="tick-step" aria-label="Later replay time" disabled={busy || tickIndex === REPLAY_TICKS.length - 1}
            onClick={() => onTick(tickIndex + 1)}><Icon name="arrow" size={18} /></button>
        </div>
      </div>
    </header>
  );
}

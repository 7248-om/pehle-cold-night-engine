import React, { useEffect } from "react";
import { STORY, storyKeyStep, storyTotalSeconds } from "../story.js";
import { Icon } from "../ui/index.jsx";

function formatPace(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs ? `${mins}m ${secs}s` : `${mins}m`;
}

// Story mode. Each beat only moves the clock and screen; the presenter still presses every button.
export default function PresenterRail({ index, onGo, onClose, disabled }) {
  const beat = STORY[index];
  const totalPace = formatPace(storyTotalSeconds(STORY));

  useEffect(() => {
    const onKeyDown = e => {
      const next = storyKeyStep(e, index, STORY.length, disabled);
      if (next === null) return;
      e.preventDefault();
      onGo(next);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [index, onGo, disabled]);

  // Highlight the panel this beat is about (falling back gracefully when a target is not visible yet).
  useEffect(() => {
    document.body.dataset.storyTarget = beat.focus;
    const hits = document.querySelectorAll(`[data-story-focus="${beat.focus}"]`);
    hits.forEach(el => el.classList.add("story-hit"));
    return () => {
      hits.forEach(el => el.classList.remove("story-hit"));
      delete document.body.dataset.storyTarget;
    };
  });

  return (
    <section className="presenter story" aria-label="Story mode">
      <div className="wrap">
        <div className="presenter-top">
          <ol className="story-steps">
            {STORY.map((b, i) => (
              <li key={b.id}>
                <button type="button" aria-current={i === index ? "step" : undefined}
                  aria-label={`${i + 1}. ${b.title}`} disabled={disabled} onClick={() => onGo(i)}>
                  <span className="story-num">{i + 1}</span><span className="story-title"> {b.title}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="presenter-progress" aria-hidden="true"><div style={{ width: `${((index + 1) / STORY.length) * 100}%` }} /></div>
        </div>
        <p className="story-caption" aria-live="polite">
          <strong>{index + 1}/{STORY.length} · {beat.title}</strong> ({beat.durationSec}s · ~{totalPace} total) {beat.caption}
          <br /><span className="story-do"><Icon name="arrow" size={14} /> {beat.cue}</span>
        </p>
        <div className="story-nav">
          <button type="button" disabled={disabled || index === 0} onClick={() => onGo(index - 1)}>← Back</button>
          <button type="button" disabled={disabled || index === STORY.length - 1} onClick={() => onGo(index + 1)}>Next →</button>
          <button type="button" className="story-secondary" disabled={disabled || index === 0} onClick={() => onGo(0)}>Restart</button>
          <span className="story-hint">← → to move · beats never press buttons for you</span>
          <button type="button" className="story-exit" onClick={onClose}>Skip</button>
        </div>
      </div>
    </section>
  );
}

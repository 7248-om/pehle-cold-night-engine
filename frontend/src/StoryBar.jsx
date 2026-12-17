import React from "react";
import { STORY } from "./story.js";

export default function StoryBar({ index, onGo, onClose, disabled }) {
  const beat = STORY[index];
  return (
    <section className="story" aria-label="Story mode">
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
      <p className="story-caption" aria-live="polite">
        <strong>{index + 1}. {beat.title}</strong> {beat.caption}
      </p>
      <div className="story-nav">
        <button type="button" disabled={disabled || index === 0} onClick={() => onGo(index - 1)}>← Back</button>
        <button type="button" disabled={disabled || index === STORY.length - 1} onClick={() => onGo(index + 1)}>Next →</button>
        <button type="button" className="story-exit" onClick={onClose}>Exit story</button>
      </div>
    </section>
  );
}

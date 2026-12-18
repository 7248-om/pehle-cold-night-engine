import React from "react";
import { dangerBannerState } from "../copy.js";
import { useLang } from "../langContext.jsx";

export default function DangerBanner({ forecast, fieldData }) {
  const { lang } = useLang();
  const state = dangerBannerState(forecast, fieldData);
  const text = lang === "en" ? state.en : state.hi;
  return (
    <div className="danger-banner" data-level={state.level} role="status" aria-live="polite">
      <span className="danger-emoji" aria-hidden="true">{state.emoji}</span>
      <div className="danger-text">
        <strong lang={lang === "hi" ? "hi" : undefined}>{text}</strong>
      </div>
    </div>
  );
}

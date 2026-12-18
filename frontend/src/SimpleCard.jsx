import React from "react";
import HindiAudio from "./HindiAudio.jsx";
import { clockHands, deadlineWords } from "./simpleCard.js";
import { FARMER_DISPLAY, englishAlertText, formatTime12 } from "./copy.js";
import { useLang } from "./langContext.jsx";

// Picture-first version of the farmer alert: listen, see the deadline, tap one big button.
// Icons are drawn inline so the card works offline.
function FrostIcon() {
  return (
    <svg viewBox="0 0 64 64" width="72" height="72" aria-hidden="true">
      <path d="M32 58V36" stroke="#15803d" strokeWidth="4" strokeLinecap="round" />
      <path d="M32 44c-8 0-13-5-14-12 8 0 13 4 14 12zM32 40c8 0 13-5 14-12-8 0-13 4-14 12z" fill="#22c55e" />
      <g stroke="#0ea5e9" strokeWidth="3" strokeLinecap="round">
        <path d="M32 4v20M23 9l18 10M41 9 23 19" />
      </g>
    </svg>
  );
}

function ClockIcon({ iso }) {
  const hands = clockHands(iso);
  if (!hands) return null;
  const tip = (deg, r) => [32 + r * Math.sin(deg * Math.PI / 180), 32 - r * Math.cos(deg * Math.PI / 180)];
  const [hx, hy] = tip(hands.hour, 14), [mx, my] = tip(hands.minute, 21);
  return (
    <svg viewBox="0 0 64 64" width="72" height="72" aria-hidden="true">
      <circle cx="32" cy="32" r="28" fill="#fff" stroke="#78350f" strokeWidth="4" />
      {[0, 90, 180, 270].map(d => {
        const [x1, y1] = tip(d, 22), [x2, y2] = tip(d, 26);
        return <path key={d} d={`M${x1} ${y1}L${x2} ${y2}`} stroke="#78350f" strokeWidth="3" />;
      })}
      <path d={`M32 32L${hx} ${hy}`} stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
      <path d={`M32 32L${mx} ${my}`} stroke="#b45309" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="32" r="3" fill="#78350f" />
    </svg>
  );
}

function AdviceIcon() {
  return (
    <svg viewBox="0 0 64 64" width="72" height="72" aria-hidden="true">
      <rect x="14" y="8" width="36" height="48" rx="4" fill="#fff" stroke="#134e4a" strokeWidth="4" />
      <path d="M22 22h20M22 31h20M22 40h12" stroke="#134e4a" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export default function SimpleCard({ alert, cropKey, busy, confirmed, expired, onDone, onFull }) {
  const { lang } = useLang();
  const deadline = deadlineWords(alert.action_by);
  const farmerInfo = FARMER_DISPLAY[alert.farmer_id];
  const farmerName = lang === "en" ? (farmerInfo?.nameEn ?? alert.farmer_name) : (farmerInfo?.nameHi ?? alert.farmer_name);
  const displayMsg = lang === "en" ? englishAlertText(alert, cropKey) : alert.text;
  const deadlineText = lang === "en" ? formatTime12(alert.action_by) : deadline;
  return (
    <div className="simple-card">
      <HindiAudio key={`${lang}:${displayMsg}`} text={displayMsg} rawHindi={alert.text} url={alert.audio_url} fallback={
        <p role="status" className="simple-text">
          {lang === "en" ? `Voice not available. Message: ${displayMsg}` : `हिंदी आवाज़ उपलब्ध नहीं है। संदेश: ${alert.text}`}
        </p>
      } />
      <ol className="simple-steps">
        <li><FrostIcon /><span>{lang === "en" ? `Frost tonight · ${farmerName}` : `आज रात पाला · ${farmerName}`}</span></li>
        <li><ClockIcon iso={alert.action_by} /><span>{expired
          ? (lang === "en" ? `${deadlineText} · Time passed` : `${deadline} · समय समाप्त`)
          : (lang === "en" ? `Before ${deadlineText}` : `${deadline} से पहले`)}</span></li>
        <li><AdviceIcon /><span>{lang === "en" ? "Check local agriculture advice" : "कृषि विभाग की सलाह देखें"}</span></li>
      </ol>
      <button type="button" className="simple-done" onClick={onDone} disabled={busy || confirmed}
        aria-label={confirmed
          ? (lang === "en" ? "Confirmed" : "पुष्टि दर्ज हो गई")
          : (lang === "en" ? "Checked advice, Done" : "सलाह देख ली, हो गया")}>
        <span aria-hidden="true">✓</span>
        <span>{confirmed
          ? (lang === "en" ? "Confirmed" : "दर्ज हो गया")
          : busy
            ? (lang === "en" ? "Saving…" : "दर्ज हो रहा है…")
            : (lang === "en" ? "Done" : "हो गया")}</span>
      </button>
      <button type="button" className="simple-full" onClick={onFull}>
        {lang === "en" ? "Read full message" : "पूरा संदेश पढ़ें"}
      </button>
      <p className="simple-note" lang="en">Simple view for low-literacy use. Icons have not been tested with farmers.</p>
    </div>
  );
}

import React, { useState } from "react";
import HindiAudio from "./HindiAudio.jsx";
import SimpleCard from "./SimpleCard.jsx";
import SmsPreview from "./SmsPreview.jsx";
import IvrKeypad from "./IvrKeypad.jsx";
import { PHONE_PREFS, readPhoneFlag, writePhoneFlag } from "./phonePrefs.js";
import { deadlineWords } from "./simpleCard.js";
import { CROP_META, FARMER_DISPLAY, englishAlertText, formatTime12 } from "./copy.js";
import { useLang } from "./langContext.jsx";

export default function FarmerPhone({ alert, forecast, communityTotal, communityConfirmed, busy, onDone, network }) {
  const { lang, t } = useLang();
  const farmer = forecast.decisions.find(d => d.audience === "farmer");
  const confirmed = alert.status === "CONFIRMED";
  const others = communityTotal - 1;
  const replies = communityConfirmed - Number(confirmed);
  const expired = Date.parse(forecast.as_of) >= Date.parse(alert.action_by);
  const deadline = deadlineWords(alert.action_by);
  const crop = CROP_META[forecast?.crop] || { icon: "🌱", hi: "फसल", en: "Crop" };
  const farmerInfo = FARMER_DISPLAY[alert.farmer_id];
  const farmerName = lang === "en" ? (farmerInfo?.nameEn ?? alert.farmer_name) : (farmerInfo?.nameHi ?? alert.farmer_name);
  const displayMsg = lang === "en" ? englishAlertText(alert, forecast?.crop) : alert.text;

  const [simple, setSimpleState] = useState(() => readPhoneFlag(PHONE_PREFS.simple));
  const [largeText, setLargeTextState] = useState(() => readPhoneFlag(PHONE_PREFS.largeText));
  const setSimple = on => {
    setSimpleState(on);
    writePhoneFlag(PHONE_PREFS.simple, on);
  };
  const setLargeText = on => {
    setLargeTextState(on);
    writePhoneFlag(PHONE_PREFS.largeText, on);
  };

  return (
    <article lang={lang} className="farmer-phone" data-large={largeText ? "true" : undefined} data-confirmed={confirmed ? "true" : undefined}>
      <header className="phone-header">
        <div className="phone-hero-row">
          <h3 className="phone-title">
            <span aria-hidden="true">{crop.icon} </span>
            {lang === "en" ? `${farmerName} · ${crop.en}` : `${farmerName} जी · ${crop.hi}`}
          </h3>
          <button type="button" className="simple-toggle" aria-pressed={largeText}
            aria-label={lang === "en" ? "Large text 125%" : "बड़ा पाठ 125%"} onClick={() => setLargeText(!largeText)}>
            {lang === "en" ? "Large A+" : <>बड़ा <span lang="en">A+</span></>}
          </button>
        </div>
        <span className="phone-state">
          {confirmed ? t("doneConfirmed") : (lang === "en" ? `⏰ Check before ${formatTime12(alert.action_by)}` : `⏰ ${deadline} से पहले देखें`)}
        </span>
      </header>

      {network?.queued > 0 && (
        <div className="network-queue" role="status">
          <span>
            {lang === "en"
              ? `${network.queued} message saved on phone`
              : `${network.queued} संदेश फ़ोन में रुका है`}
          </span>
          <button type="button" onClick={network.onSync} disabled={busy}>
            {lang === "en" ? "Send" : "भेजें"}
          </button>
        </div>
      )}

      {simple ? (
        <SimpleCard alert={alert} cropKey={forecast?.crop} busy={busy} confirmed={confirmed} expired={expired}
          onDone={onDone} onFull={() => setSimple(false)} />
      ) : (
        <div className="phone-body">
          {["REMINDED", "FLAGGED"].includes(alert.status) && (
            <p role="status" className="phone-reminder">{t("reminderBanner")}</p>
          )}

          {/* Hero Message */}
          <div className="phone-message-card">
            <p className="phone-message">{displayMsg}</p>
            <div className="phone-window" data-expired={expired ? "true" : undefined}>
              <strong>{expired ? t("timeExpiredLabel") : t("byTimeLabel")}</strong>{" "}
              <span lang="en">{formatTime12(alert.action_by)}</span>{lang === "hi" ? ` (${deadline})` : ""}
            </div>
          </div>

          {/* Big Listen Button */}
          <HindiAudio key={`${lang}:${displayMsg}`} text={displayMsg} rawHindi={alert.text} url={alert.audio_url} />

          {/* Big Green Done Button */}
          <button type="button" className="phone-done" onClick={onDone} disabled={busy || confirmed}>
            {confirmed ? t("doneConfirmed") : busy ? t("doneSaving") : t("doneBtn")}
          </button>

          {confirmed && alert.confirmed_at && (
            <div role="status" className="phone-confirmed">
              {t("confirmedAt", { time: formatTime12(alert.confirmed_at) })}
            </div>
          )}

          {others > 0 && replies >= 0 && replies <= others && (
            <aside aria-label={lang === "en" ? "Village replies" : "समुदाय की पुष्टि"} className="phone-community">
              {t("communityPeers", { others, replies })}
            </aside>
          )}

          <details className="phone-why">
            <summary>{t("moreOptions")}</summary>
            <div className="phone-more-stack">
              <div className="phone-more-actions">
                <button type="button" className="simple-toggle" aria-pressed={simple} onClick={() => setSimple(true)}>
                  {t("pictureCard")}
                </button>
                {network && !confirmed && (
                  <button type="button" className="simple-toggle" aria-pressed={network.offline}
                    onClick={() => network.setOffline(!network.offline)}>
                    {lang === "en"
                      ? (network.offline ? "Network: Offline" : "Network: Online")
                      : (network.offline ? "नेटवर्क बंद" : "नेटवर्क चालू")}
                  </button>
                )}
              </div>
              {farmer && (
                <div className="phone-why-inner">
                  <strong>{lang === "en" ? "Why this alert?" : "यह संदेश क्यों आया?"}</strong>
                  <p>
                    {lang === "en"
                      ? `${crop.en} danger limit is ${forecast.damage_threshold_c}°C.${forecast.strong_disagreement ? " Weather reports differ." : " Weather reports show cold risk."}`
                      : `${crop.hi} की ठंड सीमा ${forecast.damage_threshold_c}°C है।${forecast.strong_disagreement ? " मौसम रिपोर्टों में अंतर है।" : " मौसम रिपोर्टें ठंड बता रही हैं।"}`}
                  </p>
                </div>
              )}
              <SmsPreview text={alert.text} />
              <IvrKeypad text={alert.text} confirmed={confirmed} expired={expired} busy={busy} onDone={onDone} />
            </div>
          </details>
        </div>
      )}
    </article>
  );
}

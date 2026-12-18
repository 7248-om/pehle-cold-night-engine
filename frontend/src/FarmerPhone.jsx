import React, { useState } from "react";
import HindiAudio from "./HindiAudio.jsx";
import SimpleCard from "./SimpleCard.jsx";
import SmsPreview from "./SmsPreview.jsx";
import IvrKeypad from "./IvrKeypad.jsx";
import { PHONE_PREFS, readPhoneFlag, writePhoneFlag } from "./phonePrefs.js";

const time = new Intl.DateTimeFormat("hi-IN", {
  day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  hourCycle: "h23", timeZone: "Asia/Kolkata",
});

function percent(value) {
  return (value * 100).toLocaleString("hi-IN", { maximumFractionDigits: 2 }) + "%";
}

export default function FarmerPhone({ alert, forecast, communityTotal, communityConfirmed, busy, onDone, network }) {
  const farmer = forecast.decisions.find(d => d.audience === "farmer");
  const confirmed = alert.status === "CONFIRMED";
  const others = communityTotal - 1;
  const replies = communityConfirmed - Number(confirmed);
  const expired = Date.parse(forecast.as_of) >= Date.parse(alert.action_by);
  // Remember display toggles across reloads after Done, for this browser session only.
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
    <article lang="hi" className="farmer-phone" data-large={largeText ? "true" : undefined} data-confirmed={confirmed ? "true" : undefined}>
      <header className="phone-header">
        <div className="phone-top">
          <span className="phone-app">PEHLE · अभ्यास · {alert.alert_id}</span>
          <div className="phone-actions">
            <button type="button" className="simple-toggle" aria-pressed={largeText}
              aria-label="बड़ा पाठ 125%" onClick={() => setLargeText(!largeText)}>
              बड़ा <span lang="en">/ 125%</span>
            </button>
            <button type="button" className="simple-toggle" aria-pressed={simple} onClick={() => setSimple(!simple)}>
              सरल <span lang="en">/ Simple</span>
            </button>
          </div>
        </div>
        <h3 className="phone-title">{alert.farmer_name} · पाले की आशंका</h3>
        <span className="phone-state">{confirmed ? "✓ पुष्टि दर्ज हो गई" : "पुष्टि बाकी है"}</span>
        {network && !confirmed && (
          <div className="network-row">
            <button type="button" className="simple-toggle" aria-pressed={network.offline}
              onClick={() => network.setOffline(!network.offline)}>
              {network.offline ? "नेटवर्क बंद" : "नेटवर्क चालू"} <span lang="en">· {network.offline ? "Offline" : "Online"} (simulated)</span>
            </button>
          </div>
        )}
      </header>
      {network?.queued > 0 && (
        <div className="network-queue" role="status">
          <span>{network.queued} पुष्टि फ़ोन में रुकी है <span lang="en">· {network.queued} queued, not sent</span></span>
          <button type="button" onClick={network.onSync} disabled={busy}>भेजें <span lang="en">· Sync</span></button>
        </div>
      )}
      {simple ? (
        <SimpleCard alert={alert} busy={busy} confirmed={confirmed} expired={expired}
          onDone={onDone} onFull={() => setSimple(false)} />
      ) : (
      <div className="phone-body">
        <div className="phone-window" data-expired={expired ? "true" : undefined}>
          <strong>{expired ? "सलाह देखने का समय समाप्त" : "सलाह देखने का समय"} · IST</strong>
          <div>{time.format(new Date(alert.send_time))} से {time.format(new Date(alert.action_by))} तक</div>
        </div>
        {["REMINDED", "FLAGGED"].includes(alert.status) && (
          <p role="status" className="phone-reminder">
            अनुस्मारक · सलाह देख ली है तो हो गया दबाएँ।
            {alert.status === "FLAGGED" && " समन्वयक को सूचना दी गई है।"}
          </p>
        )}
        <p className="phone-message">{alert.text}</p>
        <HindiAudio key={alert.text} text={alert.text} url={alert.audio_url} />
        <button type="button" className="phone-done" onClick={onDone} disabled={busy || confirmed}>
          {confirmed ? "✓ पुष्टि दर्ज हो गई (CONFIRMED)" : busy ? "दर्ज हो रहा है…" : "सलाह देख ली · हो गया (Done)"}
        </button>
        {confirmed && alert.confirmed_at && (
          <div role="status" className="phone-confirmed">
            पुष्टि का समय · {time.format(new Date(alert.confirmed_at))} IST
          </div>
        )}
        {others > 0 && replies >= 0 && replies <= others && (
          <aside aria-label="समुदाय की पुष्टि" className="phone-community">
            गाँव के {others} अन्य किसानों में से {replies} ने सलाह देखने की पुष्टि की है।
            {!confirmed && " आपने सलाह देख ली है तो ही हो गया दबाएँ।"}
          </aside>
        )}
        {farmer && (
          <details className="phone-why">
            <summary>यह चेतावनी क्यों? <span lang="en">· Why this alert?</span></summary>
            <p>यह अभ्यास का स्कोर है। इससे पाला पड़ने की सही संभावना पता नहीं चलती।</p>
            <p>
              फसल के लिए ठंड की सीमा {forecast.damage_threshold_c}°C है। मॉडल का स्कोर {percent(farmer.p_event)} है।
              {farmer.should_alert ? " यह चेतावनी की सीमा से ऊपर है।" : " यह चेतावनी की सीमा से ऊपर नहीं है।"}
              {forecast.strong_disagreement && " मौसम के अलग-अलग अनुमानों में बड़ा अंतर है।"}
            </p>
            <p>मॉडल का स्कोर {percent(farmer.threshold)} से ऊपर होने पर ही चेतावनी का नियम लागू होता है।
              बराबर या कम होने पर यह नियम लागू नहीं होता।</p>
          </details>
        )}
        <SmsPreview text={alert.text} />
        <IvrKeypad text={alert.text} confirmed={confirmed} expired={expired} busy={busy} onDone={onDone} />
      </div>
      )}
    </article>
  );
}

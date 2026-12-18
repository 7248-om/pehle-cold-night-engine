import React, { useState } from "react";
import { IVR_KEYS, IVR_PROMPT, ivrKey } from "./ivr.js";

// Simulated feature-phone call. Nothing is dialled; key 1 uses the same Done action.
function speak(text) {
  const synth = window.speechSynthesis;
  const voice = synth?.getVoices().find(v => v.localService && /^hi([-_]IN)?$/i.test(v.lang));
  if (!synth || !voice) return false;
  synth.cancel();
  const clip = new SpeechSynthesisUtterance(text);
  clip.voice = voice;
  clip.lang = "hi-IN";
  clip.rate = 0.9;
  synth.speak(clip);
  return true;
}

export default function IvrKeypad({ text, confirmed, expired, busy, onDone }) {
  const [screen, setScreen] = useState(IVR_PROMPT);
  const [repeated, setRepeated] = useState(false);
  const press = key => {
    const result = ivrKey(key, { confirmed, expired });
    setScreen(result.message);
    setRepeated(false);
    if (result.action === "confirm") onDone();
    if (result.action === "repeat") setRepeated(!speak(text));
  };
  return (
    <details className="ivr">
      <summary>फ़ोन कॉल से जवाब <span lang="en">· Simulated phone keypad</span></summary>
      <p className="ivr-note" lang="en">For farmers without a smartphone. Simulated: no call is placed. Key 1 records the same confirmation as Done.</p>
      <div className="ivr-screen" role="status">{screen}</div>
      {repeated && <p className="ivr-text">इस डिवाइस में हिंदी आवाज़ नहीं है। सलाह: {text}</p>}
      <div className="ivr-keys" role="group" aria-label="फ़ोन के बटन">
        {IVR_KEYS.map(k => (
          <button key={k} type="button" disabled={busy} onClick={() => press(k)}
            aria-label={k === "1" ? "1 · सलाह सुन ली" : k === "2" ? "2 · दोबारा सुनें" : k}>{k}</button>
        ))}
      </div>
    </details>
  );
}

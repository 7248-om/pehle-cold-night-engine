import React, { useEffect, useRef, useState } from "react";
import { useLive } from "./context.jsx";

// One speaker across the farmer's cards. Never send farm text to a network voice.
let stopCurrent;

export default function LiveListen({ text, language }) {
  const { lang, say } = useLive();
  const speech = language || lang;
  const [state, setState] = useState("idle");
  const own = useRef(null);
  useEffect(() => {
    setState("idle");
    return () => own.current?.();
  }, [text, lang, speech]);

  function toggle() {
    if (own.current) return own.current();
    stopCurrent?.();
    const synth = window.speechSynthesis;
    const local = synth?.getVoices().filter(v => v.localService && v.lang.split(/[-_]/)[0].toLowerCase() === speech);
    const voice = local?.find(v => /[-_]IN$/i.test(v.lang)) || local?.[0];
    if (!voice || !window.SpeechSynthesisUtterance) return setState("missing");

    function finish(next) {
      if (own.current !== stop) return;
      own.current = null;
      stopCurrent = null;
      setState(next);
    }
    function stop() {
      finish("done");
      synth.cancel();
    }
    own.current = stopCurrent = stop;
    // Keep individual requests short for mobile speech engines.
    const parts = text.split(/\n+|(?<=[.।!?])\s+/).filter(Boolean);
    function speak() {
      if (own.current !== stop) return;
      if (!parts.length) return finish("done");
      const line = new SpeechSynthesisUtterance(parts.shift());
      line.lang = voice.lang;
      line.voice = voice;
      line.rate = 0.9;
      line.onend = speak;
      line.onerror = () => finish("failed");
      try { synth.speak(line); } catch { finish("failed"); }
    }
    setState("playing");
    speak();
  }

  const playing = state === "playing";
  return <div>
    <button type="button" className="phone-listen" aria-pressed={playing} onClick={toggle}>
      <span aria-hidden="true">{playing ? "⏹" : "🔊"}</span>
      {playing ? say("Stop", "रोकें") : state === "done" ? say("Listen again", "फिर सुनें") : say("Listen", "सुनें")}
    </button>
    {state === "missing" && <p role="status">{speech === "hi"
      ? say("Install a Hindi voice on this device or try another browser.", "इस डिवाइस पर हिंदी आवाज़ जोड़ें या दूसरा ब्राउज़र आज़माएँ।")
      : say("Install an English voice on this device or try another browser.", "इस डिवाइस पर अंग्रेज़ी आवाज़ जोड़ें या दूसरा ब्राउज़र आज़माएँ।")}</p>}
    {state === "failed" && <p role="status">{say("Playback stopped. Tap Listen to retry.", "आवाज़ रुक गई। फिर से सुनें दबाएँ।")}</p>}
  </div>;
}

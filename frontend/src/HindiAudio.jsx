import React, { useEffect, useRef, useState } from "react";
import { useLang } from "./langContext.jsx";

const packs = import.meta.glob("./pehle-voice.json", { eager: true, import: "default" });
const clips = packs["./pehle-voice.json"] ?? {};

export default function HindiAudio({ text, rawHindi, url, fallback, schedule = false }) {
  const { lang: ui } = useLang();
  const lang = schedule ? "hi" : ui;
  url = url || clips[rawHindi || text];
  const synth = window.speechSynthesis;
  const active = useRef(null);
  const [voice, setVoice] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    if (!synth) return;
    const prefix = lang === "en" ? /^en([-_][A-Z]{2})?$/i : /^hi([-_]IN)?$/i;
    const refresh = () => setVoice(synth.getVoices().find(v => v.localService && prefix.test(v.lang)));
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => {
      synth.removeEventListener("voiceschanged", refresh);
      if (active.current) {
        active.current = null;
        synth.cancel();
      }
    };
  }, [synth, lang]);

  function toggle() {
    if (active.current) {
      active.current = null;
      synth.cancel();
      setPlaying(false);
      return;
    }
    const clip = new SpeechSynthesisUtterance(text);
    clip.voice = voice;
    clip.lang = lang === "en" ? "en-IN" : "hi-IN";
    clip.rate = 0.9;
    active.current = clip;
    clip.onend = clip.onerror = event => {
      if (active.current !== clip) return;
      active.current = null;
      setPlaying(false);
      if (event.type === "error") setFailure("device");
    };
    setPlaying(true);
    setPlayed(true);
    try {
      synth.speak(clip);
    } catch {
      active.current = null;
      setPlaying(false);
      setFailure("device");
    }
  }

  if (url && !failure) {
    return <>
      {url.startsWith("/pehle-voice/polly-") && <small lang="en" className="phone-audio-source">Amazon Polly · Kajal · {schedule ? "Hindi schedule" : "Recorded Hindi alert"}</small>}
      <audio controls preload="none" src={url} onError={() => setFailure("url")}
        aria-label={schedule ? "हिंदी योजना" : lang === "en" ? "Recorded Hindi alert" : "हिंदी संदेश"} className="phone-audio" />
    </>;
  }
  if (!voice || failure === "device") {
    return fallback ?? (
      <div role="status" className="phone-listen-fallback">
        <span aria-hidden="true">🔊</span>
        <span>{lang === "en" ? "Voice not available · read the alert above" : "आवाज़ उपलब्ध नहीं है · ऊपर हिंदी संदेश पढ़ें"}</span>
      </div>
    );
  }
  const label = lang === "en"
    ? (playing ? "Stop" : played ? "Listen again" : "Listen")
    : (playing ? "रोकें" : played ? "फिर सुनें" : "सुनें");
  return (
    <button type="button" className="phone-listen" aria-pressed={playing} onClick={toggle}>
      <span aria-hidden="true">{playing ? "⏹" : "🔊"}</span>{" "}
      <span>{label}</span>
    </button>
  );
}

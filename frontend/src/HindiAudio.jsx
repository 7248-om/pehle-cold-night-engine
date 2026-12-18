import React, { useEffect, useRef, useState } from "react";

const packs = import.meta.glob("./pehle-voice.json", { eager: true, import: "default" });
const clips = packs["./pehle-voice.json"] ?? {};

export default function HindiAudio({ text, url, fallback }) {
  url = url || clips[text];
  const synth = window.speechSynthesis;
  const active = useRef(null);
  const [voice, setVoice] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const [failure, setFailure] = useState(null);

  useEffect(() => {
    if (!synth) return;
    const refresh = () => setVoice(synth.getVoices().find(
      v => v.localService && /^hi([-_]IN)?$/i.test(v.lang)
    ));
    refresh();
    synth.addEventListener("voiceschanged", refresh);
    return () => {
      synth.removeEventListener("voiceschanged", refresh);
      if (active.current) {
        active.current = null;
        synth.cancel();
      }
    };
  }, [synth]);

  function toggle() {
    if (active.current) {
      active.current = null;
      synth.cancel();
      setPlaying(false);
      return;
    }
    const clip = new SpeechSynthesisUtterance(text);
    clip.voice = voice;
    clip.lang = "hi-IN";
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
      {url.startsWith("/pehle-voice/polly-") && <small lang="en" className="phone-audio-source">Amazon Polly · Kajal · Recorded Hindi alert</small>}
      <audio controls preload="none" src={url} onError={() => setFailure("url")}
        aria-label="हिंदी संदेश" className="phone-audio" />
    </>;
  }
  if (!voice || failure === "device") {
    return fallback ?? <p role="status">हिंदी आवाज़ उपलब्ध नहीं है। ऊपर लिखा संदेश पढ़ें।</p>;
  }
  return (
    <button type="button" className="phone-listen" aria-pressed={playing} onClick={toggle}>
      <span aria-hidden="true">{playing ? "■" : "▶"}</span>{" "}
      {playing ? "आवाज़ रोकें · Stop" : played ? "फिर से सुनें · Listen again" : "सुनें · Listen"}
      <small> (डिवाइस की आवाज़ · device voice)</small>
    </button>
  );
}

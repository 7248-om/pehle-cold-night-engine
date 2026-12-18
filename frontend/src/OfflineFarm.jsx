import React, { useEffect, useState } from "react";
import { FARM } from "./replayConfig.js";
import { writeFarmStep } from "./apiClient.js";
import { formatTime12 } from "./copy.js";
import { LanguageProvider } from "./langContext.jsx";
import HindiAudio from "./HindiAudio.jsx";

const key = "pehle.offline.schedule";
const packs = import.meta.glob("./pehle-voice.json", { eager: true, import: "default" });
const clips = packs["./pehle-voice.json"] ?? {};

export function rememberPlan(runId, night, lang) {
  if (!night || night.read_only) return;
  try {
    const old = JSON.parse(sessionStorage.getItem(key));
    if (!night.plan_id) return sessionStorage.removeItem(key);
    const pending = old?.runId === runId && old.night.plan_id === night.plan_id ? old.pending : [];
    sessionStorage.setItem(key, JSON.stringify({runId, night, lang, pending}));
  } catch { return; }
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  return prepare(night);

}

async function prepare(night) {
  await navigator.serviceWorker.register("/farm-worker.js");
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, {once:true}));
  }
  const cache = await caches.open("pehle-static-1");
  const assets = [...document.querySelectorAll("script[src],link[rel=stylesheet]")]
    .map(el => el.src || el.href).filter(url => url.startsWith(location.origin + "/assets/"));
  const audio = night.tasks.map(t => clips[t.text_hi]).filter(Boolean);
  await cache.addAll([...new Set([...assets, ...audio, "/"])]);
  return audio.length === night.tasks.length ? "ready" : "text";
}

function read() {
  try {
    return sessionStorage.getItem("pehle.demo.login") === FARM.farmerId
      ? JSON.parse(sessionStorage.getItem(key)) : null;
  } catch { return null; }
}

export default function OfflineFarm({ children }) {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [saved, setSaved] = useState(read);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const lost = () => { setSaved(read()); setOffline(true); };
    const back = () => setOffline(false);
    window.addEventListener("offline", lost);
    window.addEventListener("online", back);
    return () => {
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", back);
    };
  }, []);
  const pending = saved?.pending?.length;
  useEffect(() => {
    if (offline || !pending) return;
    let cancelled = false;
    const start = setTimeout(async () => {
      try {
        const night = await writeFarmStep(saved.runId, FARM, "done",
          { revision: saved.night.revision, field_id: saved.pending[0] });
        if (cancelled) return;
        const next = {...saved, night, pending: saved.pending.slice(1)};
        sessionStorage.setItem(key, JSON.stringify(next));
        setSaved(next);
        if (!next.pending.length) location.reload();
      } catch { if (!cancelled) setFailed(true); }
    }, 0);
    return () => { cancelled = true; clearTimeout(start); };
  }, [saved, pending, offline, retry]);
  if ((!offline && !pending) || !saved) return children;
  const {night, lang} = saved;
  const say = (en, hi) => lang === "en" ? en : hi;
  function queue(id) {
    const next = {...saved, pending: [...saved.pending, id]};
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
    } catch { setFailed(true); }
  }
  return <LanguageProvider value={{lang}}>
    <main className="app stack" lang={lang}>
      <h1>{offline ? say("Offline schedule", "ऑफ़लाइन योजना") : say("Syncing work", "काम भेज रहे हैं")}</h1>
      <p>{say("Simulated snapshot. Forecast may have changed.", "अभ्यास। पूर्वानुमान बदल सकता है।")} · {formatTime12(night.now)} IST</p>
      {night.tasks.map(task => <article className="card stack" key={task.field_id}>
        <strong>{task.field_id} · {task.text_hi}</strong>
        {night.completed[task.field_id] ? <b>✓</b> : saved.pending.includes(task.field_id)
          ? <p>{say("Waiting to sync", "भेजना बाकी है")}</p> : <>
            {!night.outdated && Date.parse(night.now) <= Date.parse(task.by) && <HindiAudio schedule text={task.text_hi}/>}
            {offline && (!task.stop || Date.parse(night.now) >= Date.parse(task.stop)) &&
              <button className="btn btn-primary" onClick={() => queue(task.field_id)}>{say("Record offline", "ऑफ़लाइन दर्ज करें")}</button>}
          </>}
      </article>)}
      {failed && <div role="alert">
        <p>{say("Could not sync. Review the current plan before recording again.", "सहेज नहीं पाए। फिर से दर्ज करने से पहले योजना देखें।")}</p>
        <button className="btn" onClick={() => { setFailed(false); setRetry(retry + 1); }}>{say("Retry", "फिर प्रयास करें")}</button>
        <button className="btn" onClick={() => { sessionStorage.removeItem(key); location.reload(); }}>{say("Discard pending edits and reload", "बाकी बदलाव हटाएँ और फिर खोलें")}</button>
      </div>}
    </main>
  </LanguageProvider>;
}

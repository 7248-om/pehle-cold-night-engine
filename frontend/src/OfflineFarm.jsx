import React, { useEffect, useRef, useState } from "react";
import { FARM } from "./replayConfig.js";
import { writeFarmStep } from "./apiClient.js";
import { formatTime12 } from "./copy.js";
import { LanguageProvider } from "./langContext.jsx";
import HindiAudio from "./HindiAudio.jsx";
import {
  clearPrivateData,
  loadOfflinePlan,
  OFFLINE_SCHEDULE_KEY,
  queueFieldCompletion,
  saveOfflinePlan,
  syncOfflineFieldCompletions,
} from "./offlineQueue.js";

const packs = import.meta.glob("./pehle-voice.json", { eager: true, import: "default" });
const clips = packs["./pehle-voice.json"] ?? {};

function persistentStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function tabStorage() {
  try { return globalThis.sessionStorage ?? null; } catch { return null; }
}

export function rememberPlan(runId, night, lang) {
  if (!night || night.read_only) return;
  saveOfflinePlan(persistentStorage(), runId, night, lang);
  if (!night.plan_id) return;
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  return prepare(night);
}

async function prepare(night) {
  await navigator.serviceWorker.register("/farm-worker.js");
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise(resolve => navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true }));
  }
  const cache = await caches.open("pehle-static-1");
  const assets = [...document.querySelectorAll("script[src],link[rel=stylesheet]")]
    .map(el => el.src || el.href).filter(url => url.startsWith(location.origin + "/assets/"));
  const audio = night.tasks.map(t => clips[t.text_hi]).filter(Boolean);
  await cache.addAll([...new Set([...assets, ...audio, "/"])]);
  return audio.length === night.tasks.length ? "ready" : "text";
}

function read() {
  return loadOfflinePlan(persistentStorage(), FARM.farmerId);
}

export default function OfflineFarm({ children }) {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [saved, setSaved] = useState(read);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const syncing = useRef(false);

  useEffect(() => {
    const lost = () => { setSaved(read()); setOffline(true); };
    const back = () => { setSaved(read()); setOffline(false); };
    window.addEventListener("offline", lost);
    window.addEventListener("online", back);
    return () => {
      window.removeEventListener("offline", lost);
      window.removeEventListener("online", back);
    };
  }, []);

  const pending = saved?.pending?.length ?? 0;
  useEffect(() => {
    if (offline || !pending || syncing.current) return;
    let cancelled = false;
    syncing.current = true;
    const start = setTimeout(async () => {
      try {
        const result = await syncOfflineFieldCompletions(
          persistentStorage(),
          saved,
          ({ runId, revision, fieldId }) =>
            writeFarmStep(runId, FARM, "done", { revision, field_id: fieldId })
        );
        if (cancelled) return;
        if (result.saved) setSaved(result.saved);
        if (result.failed) {
          setFailed(true);
        } else if (!result.saved?.pending?.length) {
          location.reload();
        }
      } finally {
        syncing.current = false;
      }
    }, 0);
    return () => { cancelled = true; clearTimeout(start); };
  }, [saved, pending, offline, retry]);

  if ((!offline && !pending) || !saved) return children;
  const { night, lang } = saved;
  const say = (en, hi) => lang === "en" ? en : hi;

  function queue(id) {
    try {
      setSaved(queueFieldCompletion(persistentStorage(), saved, id));
    } catch {
      setFailed(true);
    }
  }

  function discardAndReload() {
    try { persistentStorage()?.removeItem(OFFLINE_SCHEDULE_KEY); } catch { /* ignore */ }
    location.reload();
  }

  function signOutOffline() {
    clearPrivateData(persistentStorage(), tabStorage());
    location.reload();
  }

  return <LanguageProvider value={{ lang }}>
    <main className="app stack" lang={lang}>
      <h1>{offline ? say("Offline schedule", "ऑफ़लाइन योजना") : say("Syncing work", "काम भेज रहे हैं")}</h1>
      <p>{say("Saved offline copy survives browser reopen. Forecast may have changed.",
        "ब्राउज़र बंद करके खोलने पर भी सहेजी योजना रहती है। पूर्वानुमान बदल सकता है।")} · {formatTime12(night.now)} IST</p>
      {night.tasks.map(task => <article className="card stack" key={task.field_id}>
        <strong>{task.field_id} · {task.text_hi}</strong>
        {night.completed[task.field_id] ? <b>✓</b> : saved.pending.includes(task.field_id)
          ? <p>{say("Waiting to sync", "भेजना बाकी है")}</p> : <>
            {!night.outdated && Date.parse(night.now) <= Date.parse(task.by) && <HindiAudio schedule text={task.text_hi} />}
            {offline && (!task.stop || Date.parse(night.now) >= Date.parse(task.stop)) &&
              <button className="btn btn-primary" onClick={() => queue(task.field_id)}>{say("Record offline", "ऑफ़लाइन दर्ज करें")}</button>}
          </>}
      </article>)}
      <button className="btn" onClick={signOutOffline}>{say("Sign out & clear saved data", "साइन आउट करें और सहेजा डेटा हटाएँ")}</button>
      {failed && <div role="alert">
        <p>{say("Could not sync. Review the current plan before recording again.", "सहेज नहीं पाए। फिर से दर्ज करने से पहले योजना देखें।")}</p>
        <button className="btn" onClick={() => { setFailed(false); setRetry(retry + 1); }}>{say("Retry", "फिर प्रयास करें")}</button>
        <button className="btn" onClick={discardAndReload}>{say("Discard pending edits and reload", "बाकी बदलाव हटाएँ और फिर खोलें")}</button>
      </div>}
    </main>
  </LanguageProvider>;
}

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { live } from "./liveApi.js";
import { errorText } from "./hindi.js";

export const LiveContext = createContext(null);
export const useLive = () => useContext(LiveContext);

export function Notice({ error }) {
  const { lang } = useLive();
  if (!error) return null;
  return <p role="alert" className="live-error">{errorText(error, lang)}</p>;
}

// Load one /v2 resource; reload() fetches it again.
export function useResource(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setError(null);
    if (!path) return;
    live(path).then(d => alive && setData(d), e => alive && setError(e));
    return () => { alive = false; };
  }, [path, tick]);
  return { data, error, reload: useCallback(() => setTick(t => t + 1), []) };
}

// Run one write at a time and keep its error for the form.
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const run = useCallback(async fn => {
    setBusy(true); setError(null);
    try { return await fn(); } catch (e) { setError(e); return null; } finally { setBusy(false); }
  }, []);
  return { busy, error, run, setError };
}

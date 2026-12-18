import React, { useState } from "react";
import { ageMinutes, fetchLive, summarize } from "./liveWeather.js";
import { Button } from "./ui/index.jsx";

const istNow = () => new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 16);

// A04: live weather on its own card. The replay above stays the default and is never mixed in.
export default function LiveWeather() {
  const [state, setState] = useState({ status: "idle" });
  async function load(simulateOutage = false) {
    setState({ status: "loading" });
    try {
      const json = await fetchLive({ simulateOutage });
      const at = istNow();
      setState({ status: "ok", data: summarize(json, at, at) });
    } catch (error) {
      setState({ status: "error", message: error.message });
    }
  }
  const { status, data } = state;
  return <section className="card stack live-weather" aria-labelledby="lw-title" data-testid="live-weather">
    <h3 id="lw-title">Live weather check <span className="tag">Separate from the replay</span></h3>
    <p className="small muted">Fetches today’s Open-Meteo forecast for Khandauli when you press the button.
      It does not change the replay night, alerts or plans, and nothing is sent anywhere else.</p>
    <div className="more-actions">
      <Button variant="secondary" onClick={() => load()} disabled={status === "loading"}>Check live forecast</Button>
      <Button variant="secondary" onClick={() => load(true)} disabled={status === "loading"}>Simulate provider outage</Button>
    </div>
    <div aria-live="polite">
      {status === "loading" && <p role="status">Contacting Open-Meteo…</p>}
      {status === "error" && <p role="alert" data-testid="live-error">Live forecast unavailable: {state.message} The replay keeps working.</p>}
      {status === "ok" && <dl className="lw-facts">
        <div><dt>Location</dt><dd>{data.place} (27.32, 78.08)</dd></div>
        <div><dt>Provider</dt><dd>{data.provider} · models {data.models.map(m => m.model).join(", ")}</dd></div>
        <div><dt>Captured</dt><dd>{data.fetchedAt.replace("T", " ")} IST · {ageMinutes(data.fetchedAt + ":00+05:30", istNow() + ":00+05:30")} min old</dd></div>
        <div><dt>Next 12 hours</dt><dd>{data.models.map(m => `${m.model}: ${m.min_c ?? "—"} °C`).join(" · ")}</dd></div>
        <div><dt>Model disagreement</dt><dd>{data.spread_c == null ? "Not enough models" : `${data.spread_c} °C${data.disagree ? " · models disagree" : ""}`}</dd></div>
        <div><dt>Note</dt><dd>2 m air temperature only. No field cooling or crop rule is applied here.</dd></div>
      </dl>}
    </div>
  </section>;
}

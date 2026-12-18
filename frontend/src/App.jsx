import CropEvidence from "./CropEvidence.jsx";
import AwsTrace from "./AwsTrace.jsx";
import Counterfactual from "./Counterfactual.jsx";
import WhatIfCutoffs from "./WhatIfCutoffs.jsx";
import CropCompare from "./CropCompare.jsx";
import WarmNight from "./WarmNight.jsx";
import ZoneMap from "./ZoneMap.jsx";
import { enqueueTap, replayQueue, syncSummary, restoreQueue, pendingAfterSync } from "./offlineQueue.js";
import { LABELS, readLang, writeLang } from "./coordLabels.js";
import { DEPLOYMENT } from "./deployment.js";
import DawnReport from "./DawnReport.jsx";
import HowItRuns from "./HowItRuns.jsx";
import NextActions from "./NextActions.jsx";
import CallList from "./CallList.jsx";
import NightTimeline from "./NightTimeline.jsx";
import StoryBar from "./StoryBar.jsx";
import { errorNotice, freshness } from "./serviceNotice.js";
import { STORY } from "./story.js";
import { canClaim, claimLockMessage } from "./claimGate.js";
import { rerouteReason } from "./rerouteReason.js";
import { FARMER_PROFILES, REPLAY_TICKS, TABS, linkedView } from "./replayConfig.js";
import NightOverview from "./NightOverview.jsx";
import Fulfillment from "./Fulfillment.jsx";
import BlanketPlan from "./BlanketPlan.jsx";
import ZoneRanking from "./ZoneRanking.jsx";
import CommunityDashboard from "./CommunityDashboard.jsx";
import FarmerPhone from "./FarmerPhone.jsx";
import GlossaryTerm from "./GlossaryTerm.jsx";
import RevisionDiff from "./RevisionDiff.jsx";
import React, { useCallback, useEffect, useRef, useState } from "react";

import catalogue from "../../backend/data/crops.json";
import ForecastBandChart from "./ForecastBandChart.jsx";
import {
  updateDispatch,
  claimBundle,
  confirmAlert,
  fetchAlert,
  fetchDashboard,
  fetchDecisions,
  fetchDispatch,
  startRun,
} from "./apiClient.js";

const STATE_STYLES = {
  OPEN: { bg: "#dcfce7", fg: "#166534" },
  WAITING: { bg: "#fef3c7", fg: "#92400e" },
  EXPIRED: { bg: "#fee2e2", fg: "#991b1b" },
  CLEARED: { bg: "#e0f2fe", fg: "#075985" },
  UNTIMED: { bg: "#e2e8f0", fg: "#334155" },
};

const VOLUNTEERS = { V1: "Isha", V2: "Kabir" };
const percent = value => (value * 100).toFixed(1) + "%";

function viewFromAddress() {
  try {
    return linkedView(window.location.search);
  } catch {
    return { tickIndex: null, tab: null };
  }
}

function storyRequested() {
  try {
    return new URLSearchParams(window.location.search).has("story");
  } catch {
    return false;
  }
}

function formatIst(iso) {
  if (!iso) return "—";
  const dt = new Date(iso);
  return `${dt.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  })} · ${dt.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })} IST`;
}

const replayKey = "pehle.alerts.v2";

function resumeRequest() {
  try {
    const saved = sessionStorage.getItem(replayKey);
    if (saved) return saved;
  } catch {
    // Storage can be disabled in private browsing.
  }
  return `forecast-${crypto.randomUUID()}`;
}

export default function App() {
  const [linked] = useState(viewFromAddress);
  const [activeTab, setActiveTab] = useState(linked.tab ?? "cost-loss");
  const [tickIndex, setTickIndex] = useState(2); // 21:15 IST default
  const [farmerId, setFarmerId] = useState("F07");
  const [volunteerId, setVolunteerId] = useState("V1");

  const [runMeta, setRunMeta] = useState(null);
  const [decisionsData, setDecisionsData] = useState(null);
  const [prevDecisionsData, setPrevDecisionsData] = useState(null);
  const [alertData, setAlertData] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);
  const [dispatchData, setDispatchData] = useState(null);

  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState(null);
  const [reroute, setReroute] = useState(null);
  // Simulated network switch for the farmer phone (N09). Off queues Done taps until Sync.
  const [offline, setOffline] = useState(false);
  const [tapQueue, setTapQueue] = useState([]);
  const [coordLang, setCoordLangState] = useState(readLang);
  const setCoordLang = lang => { setCoordLangState(lang); writeLang(lang); };
  const [actionNote, setActionNote] = useState("");
  const [storyOn, setStoryOn] = useState(storyRequested);
  const [storyIndex, setStoryIndex] = useState(0);
  const [traceVersion, setTraceVersion] = useState(0);

  const generation = useRef(0);
  const [initialRequest] = useState(resumeRequest);
  const confirming = useRef(false);
  const practice = runMeta?.scenario === "community.demo";
  const currentTick = REPLAY_TICKS[tickIndex];
  const zoneName = id => dispatchData?.zones?.find(z => z.zone_id === id)?.name ?? id;
  const volunteerDecision = decisionsData?.decisions?.find(d => d.audience === "volunteer") ?? null;
  const firstWindowAudience = decisionsData?.decisions?.find(d => d.action_window)?.audience ?? null;
  const claimsAllowed = canClaim(volunteerDecision, practice, dispatchData?.approval);
  const claimNotice = claimLockMessage(volunteerDecision, practice, dispatchData?.approval);

  const selectFarmer = id => {
    setFarmerId(id);
    try {
      sessionStorage.setItem("pehle.demo.farmer", id);
    } catch {
      // Selection still works for the current page.
    }
  };

  // Story beats only navigate. Any write still needs an explicit click.
  const goToBeat = index => {
    const beat = STORY[index];
    if (!beat) return;
    setStoryIndex(index);
    setTickIndex(REPLAY_TICKS.findIndex(t => t.iso === beat.tick));
    setActiveTab(beat.tab);
    selectFarmer(beat.farmerId);
    setVolunteerId(beat.role);
    setReroute(null);
  };

  const loadRunState = useCallback(async (runId, asOfIso, selectedFarmer) => {
    const generationId = ++generation.current;
    setLoading(true);
    setError(null);
    setDecisionsData(null);
    setPrevDecisionsData(null);
    setAlertData(null);
    setDashboardData(null);
    setDispatchData(null);
    try {
      if (asOfIso === REPLAY_TICKS[0].iso) {
        throw { code: "FORECAST_UNAVAILABLE", message: "The first forecast arrives at 21:00 IST." };
      }
      const decRes = await fetchDecisions(runId, { asOf: asOfIso, farmerId: selectedFarmer });
      if (generationId !== generation.current) return;
      const farmer = decRes.decisions.find(d => d.audience === "farmer");
      const quiet = !practice && (!farmer?.first_crossing || !farmer.action_window);
      const tickPos = REPLAY_TICKS.findIndex(t => t.iso === asOfIso);
      const prevTickIso = tickPos === 4 || tickPos === 5 ? REPLAY_TICKS[tickPos - 1].iso : null;
      const prevReq = prevTickIso
        ? fetchDecisions(runId, { asOf: prevTickIso, farmerId: selectedFarmer }).catch(() => null)
        : Promise.resolve(null);
      const [prevDecRes, [alertRes, dashRes, dispRes]] = await Promise.all([
        prevReq,
        decRes.read_only ? Promise.resolve([null, null, null]) : Promise.all([
          // Forecast-driven runs create an alert only inside an open window, so 404 means none was sent.
          quiet ? null : fetchAlert(runId, selectedFarmer.replace(/^F/, "A"), selectedFarmer)
            .catch(err => { if (!practice && err.status === 404) return null; throw err; }),
          fetchDashboard(runId, asOfIso),
          fetchDispatch(runId, asOfIso),
        ]),
      ]);
      if (generationId !== generation.current) return;
      setDecisionsData(decRes);
      setPrevDecisionsData(prevDecRes);
      setAlertData(alertRes);
      setDashboardData(dashRes);
      setDispatchData(dispRes);
    } catch (err) {
      if (generationId !== generation.current) return;
      setError({
        status: err.status,
        code: err.code || "ERROR",
        message: err.message,
        retryable: Boolean(err.retryable),
      });
      if (err.code === "FORECAST_UNAVAILABLE") {
        setDecisionsData(null);
      }
    } finally {
      if (generationId === generation.current) {
        setLoading(false);
        setTraceVersion(v => v + 1);
      }
    }
  }, [practice]);

  const initDemoRun = useCallback(
    async (reqId) => {
      setLoading(true);
      setError(null);
      setActionNote("");

      try {
        const scenario = reqId.startsWith("practice-") ? "community.demo" : "community.forecast";
        const meta = await startRun(reqId, scenario);
        setOffline(false);
        let selected = "F07";
        let savedQueue = [];
        try {
          savedQueue = restoreQueue(sessionStorage, meta.run_id);
          if (sessionStorage.getItem(replayKey) === reqId) {
            const saved = sessionStorage.getItem("pehle.demo.farmer");
            if (FARMER_PROFILES.some(profile => profile.farmerId === saved)) selected = saved;
          }
          sessionStorage.setItem(replayKey, reqId);
          sessionStorage.setItem("pehle.demo.farmer", selected);
        } catch {
          // Continue with an in-memory replay when storage is unavailable.
        }
        const cursor = REPLAY_TICKS.findIndex(t => Date.parse(t.iso) >= Date.parse(meta.as_of));
        setTickIndex(linked.tickIndex ?? (cursor < 0 ? REPLAY_TICKS.length - 1 : Math.max(2, cursor)));
        setTapQueue(savedQueue);
        setFarmerId(selected);
        setVolunteerId("V1");
        setRunMeta({ ...meta, scenario });
      } catch (err) {
        setError({
          status: err.status,
          code: err.code || "INIT_FAILED",
          message: err.message,
          retryable: Boolean(err.retryable),
        });
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    initDemoRun(initialRequest);
  }, [initDemoRun, initialRequest]);

  useEffect(() => {
    if (!runMeta?.run_id) return;
    setReroute(null);
    setActionNote("");
    loadRunState(runMeta.run_id, currentTick.iso, farmerId);
  }, [runMeta?.run_id, currentTick.iso, farmerId, loadRunState]);

  useEffect(() => {
    if (!runMeta?.run_id) return;
    try {
      sessionStorage.setItem("pehle.pending", JSON.stringify({ runId: runMeta.run_id, taps: tapQueue }));
    } catch {
      if (tapQueue.length) setActionNote("Browser storage unavailable. Sync before refreshing.");
    }
  }, [tapQueue, runMeta?.run_id]);

  const handleConfirmDone = async () => {
    if (offline && runMeta?.run_id && alertData && alertData.status !== "CONFIRMED") {
      setTapQueue(q => enqueueTap(q, { alertId: alertData.alert_id, farmerId: alertData.farmer_id, tappedAt: currentTick.iso }));
      setActionNote(`Network off (simulated): Done for ${alertData.alert_id} is queued on the phone.`);
      return;
    }
    if (!runMeta?.run_id || !alertData || alertData.status === "CONFIRMED" || confirming.current) return;
    confirming.current = true;
    setActionBusy(true);
    setActionNote("");
    try {
      const conf = await confirmAlert(runMeta.run_id, alertData.alert_id, alertData.farmer_id);
      setTapQueue(q => q.filter(t => t.alertId !== alertData.alert_id));
      setActionNote(`Confirmed ${conf.alert_id} at ${formatIst(conf.confirmed_at)}.`);
      await loadRunState(runMeta.run_id, currentTick.iso, farmerId);
    } catch (err) {
      setError({ status: err.status, code: err.code, message: err.message, retryable: err.retryable });
    } finally {
      confirming.current = false;
      setActionBusy(false);
    }
  };

  const handleSync = async () => {
    if (!runMeta?.run_id || !tapQueue.length || confirming.current) return;
    confirming.current = true;
    setActionBusy(true);
    setOffline(false);
    try {
      const results = await replayQueue(tapQueue, t => confirmAlert(runMeta.run_id, t.alertId, t.farmerId));
      const s = syncSummary(results);
      const pending = pendingAfterSync(results);
      setTapQueue(pending);
      setActionNote(`Synced ${s.sent} of ${s.taps} queued ${s.taps === 1 ? "tap" : "taps"}: ` +
        `${s.confirmations} ${s.confirmations === 1 ? "confirmation" : "confirmations"} recorded` +
        (s.confirmedAt ? ` at ${formatIst(s.confirmedAt)}` : "") +
        (s.sent > s.confirmations && s.deduplicated ? ". Repeat taps returned the same record, so nothing was counted twice." : ".") +
        (pending.length ? ` ${pending.length} still queued. Retry Sync.` : ""));
      await loadRunState(runMeta.run_id, currentTick.iso, farmerId);
    } finally {
      confirming.current = false;
      setActionBusy(false);
    }
  };

  const handleDispatch = async body => {
    if (actionBusy || !runMeta?.run_id) return;
    setActionBusy(true);
    setActionNote("");
    setReroute(null);
    setError(null);
    try {
      const next = await updateDispatch(runMeta.run_id, volunteerId, body);
      setDispatchData(next);
      const labels = { donate: "Donation recorded", reassign: "Reassigned", pickup: "Picked up", deliver: "Delivered", verify: "Shelter receipt recorded",
        hold: "Claims held until you approve the pickup plan", approve: "Pickup plan approved; volunteers can reserve bundles" };
      setActionNote(labels[body.action] + (body.bundle_id ? " · " + body.bundle_id : ""));
      setTraceVersion(v => v + 1);
    } catch (err) {
      if (err.status === 409) await loadRunState(runMeta.run_id, currentTick.iso, farmerId);
      setError(err);
    } finally {
      setActionBusy(false);
    }
  };

  const handleClaimBundle = async (bundleId, race = false) => {
    if (!runMeta?.run_id || actionBusy || !claimsAllowed) return;
    setActionBusy(true);
    setActionNote("");
    setReroute(null);
    const actors = race ? ["V1", "V2"] : [volunteerId];
    try {
      const results = await Promise.allSettled(
        actors.map(actor => claimBundle(runMeta.run_id, bundleId, actor))
      );
      const notes = [];
      let failure;
      for (const [i, result] of results.entries()) {
        if (result.status === "fulfilled") {
          const res = result.value;
          notes.unshift(`${VOLUNTEERS[res.volunteer_id] ?? res.volunteer_id} reserved ${res.bundle_id} at ${formatIst(res.claimed_at)}.`);
        } else if (result.reason.code === "ALREADY_CLAIMED") {
          const next = result.reason.alternativeBundleId;
          setVolunteerId(actors[i]);
          setReroute(next);
          const winner = results.find(r => r.status === "fulfilled")?.value.volunteer_id;
          notes.push(`${VOLUNTEERS[actors[i]] ?? actors[i]} missed ${bundleId}` +
            (winner ? ` because ${VOLUNTEERS[winner] ?? winner} reserved it first. ` : " because it was already reserved. ") +
            (next ? rerouteReason(next, dispatchData, decisionsData?.zone_p_event) : "No stocked bundles remain."));
        } else {
          failure = result.reason;
        }
      }
      await loadRunState(runMeta.run_id, currentTick.iso, farmerId);
      setActionNote(notes.join(" "));
      if (failure) setError(failure);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 980, margin: "1.5rem auto", padding: "0 1rem", color: "#0f172a" }}>
      <header className="night-header">
        <div>
          <h1>Pehle · <span lang="hi">पहले</span></h1>
          <p>One cold night in Khandauli · Simulated forecast and community</p>
        </div>
        <div className="controls">
          <label>Alerts{" "}
            <select aria-label="Alerts" value={practice ? "practice" : "forecast"} disabled={loading || actionBusy}
              onChange={e => initDemoRun(`${e.target.value}-${crypto.randomUUID()}`)}>
              <option value="forecast">Forecast-driven</option>
              <option value="practice">Scripted practice</option>
            </select>
          </label>
          <button type="button" aria-pressed={storyOn}
            onClick={() => { if (storyOn) setStoryOn(false); else { setStoryOn(true); goToBeat(0); } }}>
            {storyOn ? "Story mode on" : "Story mode"}
          </button>
          <span className="badge">{DEPLOYMENT === "aws" ? "AWS DEMO · SYNTHETIC DATA" : "LOCAL REPLAY"}</span>
          <button type="button" onClick={() => initDemoRun(`${practice ? "practice" : "forecast"}-${crypto.randomUUID()}`)}
            disabled={loading || actionBusy}>
            Reset demo
          </button>
        </div>
      </header>

      {storyOn && <StoryBar index={storyIndex} onGo={goToBeat} onClose={() => setStoryOn(false)}
        disabled={actionBusy} />}

      {/* Replay Slider & Clock Metadata */}
      <section style={{ padding: "0.9rem 1rem", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, marginBottom: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem", marginBottom: "0.5rem" }}>
          <div>
            <strong>Local Time:</strong> {formatIst(decisionsData?.as_of || currentTick.iso)}
          </div>
          <div>
            <strong>Data Age:</strong>{" "}
            {decisionsData ? (
              <span className="age" data-level={freshness(decisionsData.age_minutes).level}>
                {freshness(decisionsData.age_minutes).label}
              </span>
            ) : "Unavailable"}
            {decisionsData?.forecast_at && (
              <span style={{ color: "#64748b", fontSize: "0.85rem" }}>
                {" "}(captured {formatIst(decisionsData.forecast_at)})
              </span>
            )}
          </div>
          <div>
            {loading && <span style={{ color: "#0369a1", fontWeight: 600 }}>Loading replay tick...</span>}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          <label htmlFor="replay-slider" style={{ fontWeight: 600, fontSize: "0.9rem" }}>
            Replay Slider:
          </label>
          <input
            id="replay-slider"
            type="range"
            min={0}
            max={REPLAY_TICKS.length - 1}
            step={1}
            disabled={actionBusy}
            aria-valuetext={formatIst(currentTick.iso)}
            value={tickIndex}
            onChange={(e) => setTickIndex(Number(e.target.value))}
            style={{ flex: 1, minWidth: 220 }}
          />
          <span style={{ fontSize: "0.88rem", color: "#334155", minWidth: 165 }}>{currentTick.short}</span>
        </div>
        <div className="tick-chips" role="group" aria-label="Jump to replay time">
          {REPLAY_TICKS.slice(1).map((t, i) => (
            <button key={t.iso} type="button" title={t.short} aria-pressed={tickIndex === i + 1}
              disabled={actionBusy} onClick={() => setTickIndex(i + 1)}>{t.chip}</button>
          ))}
        </div>
      </section>

      {decisionsData?.read_only && (
        <p role="status">Read-only preview. Return to {formatIst(decisionsData.cursor)} or later to see current actions.</p>
      )}
      {error && (() => {
        const notice = errorNotice(error);
        return (
          <div role="alert" className="service-alert">
            <div>
              <strong>{notice.title}</strong>
              {notice.hint && <span> · {notice.hint}</span>}
              {notice.detail && <div className="service-detail">{notice.detail} ({notice.code})</div>}
            </div>
            {notice.action === "retry" && (
              <button type="button" disabled={loading} onClick={() => runMeta?.run_id
                ? loadRunState(runMeta.run_id, currentTick.iso, farmerId)
                : initDemoRun(initialRequest)}>
                {loading ? "Retrying…" : "Retry"}
              </button>
            )}
            {notice.action === "restart" && (
              <button type="button" disabled={loading}
                onClick={() => initDemoRun(`${practice ? "practice" : "forecast"}-${crypto.randomUUID()}`)}>
                Start a new run
              </button>
            )}
          </div>
        );
      })()}

      {actionNote && (
        <div
          role="status"
          style={{
            padding: "0.7rem 1rem",
            borderRadius: 8,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            marginBottom: "1rem",
          }}
        >
          {actionNote}
        </div>
      )}

      <AwsTrace version={traceVersion} />
      <HowItRuns />

      {activeTab === "cost-loss" && decisionsData && (
        <>
          <NightOverview forecast={decisionsData} onSelect={setActiveTab} busy={actionBusy} />
          <Counterfactual forecast={decisionsData} />
          <WhatIfCutoffs runId={runMeta?.run_id} farmerId={farmerId} current={decisionsData} />
          <CropCompare runId={runMeta?.run_id} asOf={decisionsData.as_of} />
          <WarmNight />
          {!practice && <NightTimeline forecast={decisionsData} dashboard={dashboardData} dispatch={dispatchData} />}
          {tickIndex === REPLAY_TICKS.length - 1 && !practice && dashboardData && dispatchData && (
            <DawnReport forecast={decisionsData} dashboard={dashboardData} dispatch={dispatchData} />
          )}
        </>
      )}

      {/* Navigation Tabs */}
      <nav style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            aria-pressed={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: "0.5rem 0.9rem",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: activeTab === tab.id ? "#0f172a" : "#ffffff",
              color: activeTab === tab.id ? "#ffffff" : "#0f172a",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Tab Content */}
      <section style={{ border: "1px solid #cbd5e1", borderRadius: 12, padding: "1.25rem", background: "#ffffff" }}>
        {activeTab === "cost-loss" && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.75rem" }}>
              <h2 style={{ margin: 0 }}>Shared Forecast &amp; <GlossaryTerm term="cost-loss">Cost-Loss</GlossaryTerm> Thresholds</h2>
              <label style={{ fontSize: "0.9rem" }}>
                Farmer / Crop:{" "}
                <select value={farmerId} onChange={(e) => selectFarmer(e.target.value)} style={{ padding: "0.3rem 0.5rem" }}>
                  {FARMER_PROFILES.map((p) => (
                    <option key={p.farmerId} value={p.farmerId}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {decisionsData ? (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "0.75rem", marginTop: "1rem" }}>
                  <div style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: 8 }}>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Crop Risk Level</div>
                    <strong style={{ fontSize: "1.25rem" }}>{decisionsData.risk_level}</strong>
                    {decisionsData.strong_disagreement && (
                      <div style={{ fontSize: "0.78rem", color: "#b45309" }}>Strong model disagreement</div>
                    )}
                  </div>
                  <div style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: 8 }}>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Crop screening score (p)</div>
                    <strong style={{ fontSize: "1.25rem" }}>{percent(decisionsData.p_event)}</strong>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Zone air score: {percent(decisionsData.zone_p_event)}</div>
                  </div>
                  <div style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: 8 }}>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Crop &amp; Stage</div>
                    <strong style={{ fontSize: "1.05rem" }}>
                      {decisionsData.crop} ({decisionsData.stage.replaceAll("_", " ")})
                    </strong>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Boundary: {decisionsData.damage_threshold_c}°C</div>
                  </div>
                </div>

                <p style={{ color: "#475569", fontSize: ".9rem" }}>
                  These scores describe <GlossaryTerm term="model agreement">model agreement</GlossaryTerm> in a simulation. They are not calibrated frost probabilities.{" "}
                  {practice ? "This practice run starts with ten scripted alerts." :
                    "The phone and dashboard receive alerts only when a farmer’s rule triggers."}
                </p>
                <RevisionDiff previous={prevDecisionsData} current={decisionsData} />
                <ForecastBandChart data={decisionsData} />
                <CropEvidence key={farmerId + currentTick.iso} data={decisionsData}
                  rule={catalogue.crops.find(r => r.crop === decisionsData.crop && r.stage === decisionsData.stage)} />

                <h3 style={{ marginBottom: "0.5rem" }}>Audience Thresholds &amp; Decision Timing (p &gt; C/L)</h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: "0.85rem" }}>
                  {decisionsData.decisions.map((d) => {
                    const pill = STATE_STYLES[d.timing_state] || STATE_STYLES.UNTIMED;
                    return (
                      <article
                        key={d.audience}
                        style={{
                          border: "1px solid #e2e8f0",
                          borderRadius: 10,
                          padding: "0.9rem",
                          background: "#ffffff",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "0.5rem" }}>
                          <strong style={{ textTransform: "capitalize" }}>{d.audience}</strong>
                          <span style={{ padding: "0.2rem 0.55rem", borderRadius: 999, fontSize: "0.75rem", fontWeight: 700, background: pill.bg, color: pill.fg }}>
                            {d.timing_state}
                          </span>
                        </div>
                        <p style={{ margin: "0.45rem 0", fontSize: "0.86rem", color: "#334155" }}>
                          <strong>Cutoff C/L:</strong> {percent(d.threshold)} ({d.cost_weight}/{d.loss_weight}) ·{" "}
                          <strong>Score:</strong> {percent(d.p_event)} · <strong>Basis:</strong> {d.basis === "zone_air" ? "zone air" : d.basis}
                        </p>
                        <p style={{ margin: "0.35rem 0", fontSize: "0.86rem" }}>
                          <strong>Decision time:</strong>{" "}
                          {d.first_crossing ? formatIst(d.first_crossing) : "No crossing yet"}
                        </p>
                        {d.action_window && (
                          <p style={{ margin: "0.35rem 0", fontSize: "0.84rem", color: "#0f766e" }}>
                            <strong>{d.audience === firstWindowAudience ? <GlossaryTerm term="action window">Action window</GlossaryTerm> : "Action window"}:</strong> {formatIst(d.action_window.start)} → {formatIst(d.action_window.end)}
                            <br />
                            {d.action_window.action}
                          </p>
                        )}
                        <p style={{ margin: "0.45rem 0 0", fontSize: "0.82rem", color: "#475569" }}>
                          {d.crossing_reason || d.reason}
                          {d.sensitivity_note && <span style={{ display: "block" }}>{d.sensitivity_note}</span>}
                        </p>
                      </article>
                    );
                  })}
                </div>
              </>
            ) : (
              <p style={{ marginTop: "1rem", color: "#475569" }}>
                Forecast unavailable at this replay timestamp. Scrub forward to 21:00 IST or later to view the shared band and audience crossings.
              </p>
            )}

            <hr style={{ margin: "1.5rem 0", border: "none", borderTop: "1px solid #e2e8f0" }} />
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Crop Screening References ({catalogue.crops.length} crops)</summary>
              <p style={{ fontSize: "0.85rem", color: "#475569" }}>{catalogue._notice}</p>
              {catalogue.crops.map((rule) => (
                <div key={rule.crop} style={{ marginBottom: "0.75rem", fontSize: "0.88rem" }}>
                  <strong>{rule.crop} · {rule.stage.replaceAll("_", " ")}</strong> — {rule.damage_threshold_c}°C (
                  {rule.is_demo_placeholder ? "Demo placeholder" : "Reference boundary"}) ·{" "}
                  <a href={rule.source} target="_blank" rel="noreferrer">View source</a>
                </div>
              ))}
            </details>
          </>
        )}

        {activeTab === "farmer" && tapQueue.length > 0 && !decisionsData?.read_only &&
          !tapQueue.some(t => t.alertId === alertData?.alert_id && alertData.status !== "CLEARED") && (
          <button disabled={actionBusy || loading} onClick={handleSync}>Sync queued confirmations ({tapQueue.length})</button>
        )}
        {activeTab === "farmer" && (
          <div>
            {alertData?.status === "CLEARED" ? (
              <p role="status">The updated forecast cleared this alert. Follow-up has stopped.</p>
            ) : alertData ? (
              <FarmerPhone key={alertData.alert_id} alert={alertData} forecast={decisionsData}
                communityTotal={dashboardData?.community_size ?? dashboardData?.total} communityConfirmed={dashboardData?.confirmed}
                busy={loading || actionBusy} onDone={handleConfirmDone}
                network={{ offline, queued: tapQueue.filter(t => t.alertId === alertData.alert_id).length,
                  setOffline, onSync: handleSync }} />
            ) : !practice && decisionsData && !decisionsData.read_only && !error ? (
              <div role="status">
                <h3>No alert sent · {FARMER_PROFILES.find(f => f.farmerId === farmerId)?.label}</h3>
                <p lang="hi">अभी कोई चेतावनी नहीं है।</p>
                <p>{decisionsData.decisions.find(d => d.audience === "farmer")?.first_crossing
                  ? "The crop rule crossed, but its review window closed before the replay created an alert."
                  : "The crop rule has not opened an action window."} No confirmation or follow-up is needed.</p>
              </div>
            ) : (
              <p>{loading ? "Loading…" : "Unavailable for this replay time."}</p>
            )}
          </div>
        )}

        {activeTab === "dashboard" && (
          <div>
            <h2>Community Coordinator Dashboard</h2>
            {dashboardData ? (
              <>
                <div className="coord-lang">
                  <button type="button" aria-pressed={coordLang === "hi"} onClick={() => setCoordLang(coordLang === "hi" ? "en" : "hi")}
                    lang={coordLang === "hi" ? "en" : "hi"}>{LABELS[coordLang].toggle}</button>
                  {coordLang === "hi" && <small lang="hi">{LABELS.hi.draftNote}</small>}
                </div>
                {!practice && <NextActions dashboard={dashboardData} dispatch={dispatchData} forecast={decisionsData} lang={coordLang} />}
                {!practice && <CallList dashboard={dashboardData} dispatch={dispatchData} asOf={formatIst(decisionsData?.as_of || currentTick.iso)} lang={coordLang} />}
                <CommunityDashboard data={dashboardData} lang={coordLang} />
              </>
            ) : (
              <p>{loading ? "Loading…" : "Unavailable for this replay time."}</p>
            )}
          </div>
        )}

        {activeTab === "dispatch" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
              <h2 style={{ margin: 0 }}>Shelter &amp; Volunteer Dispatch</h2>
              <label style={{ fontSize: "0.9rem" }}>
                Dispatch role:{" "}
                <select value={volunteerId} disabled={actionBusy} onChange={(e) => { setVolunteerId(e.target.value); setReroute(null); }} style={{ padding: "0.3rem 0.5rem" }}>
                  <option value="V1">Isha (V1)</option>
                  <option value="V2">Kabir (V2)</option>
                  <option value="C1">Coordinator (C1)</option>
                </select>
              </label>
            </div>
            {dispatchData ? (
              <div style={{ display: "grid", gap: "0.75rem", marginTop: "1rem" }}>
                <ZoneRanking dispatch={dispatchData} forecast={decisionsData} />
                <BlanketPlan dispatch={dispatchData} forecast={decisionsData} />
                <ZoneMap dispatch={dispatchData} forecast={decisionsData} />
                <Fulfillment key={volunteerId} actor={volunteerId} data={dispatchData} busy={actionBusy} submit={handleDispatch}
                  volunteerDecision={volunteerDecision} practice={practice} />
                <h3 style={{ marginBottom: 0 }}>Bundle register</h3>
                {claimNotice && (
                  <p role="status" style={{ margin: 0, color: "#92400e", fontWeight: 600 }}>{claimNotice}</p>
                )}
                <small>
                  {practice
                    ? "Scripted practice allows claims at any time."
                    : claimsAllowed
                      ? "Pickup window is open."
                      : "Claims unlock when the volunteer window opens."}
                  {" "}Claiming reserves stock without marking it delivered.
                </small>
                {volunteerId !== "C1" && dispatchData.bundles.some(b => b.bundle_id === "B1" && b.status === "available") && (
                  <button disabled={actionBusy || loading || !claimsAllowed} onClick={() => handleClaimBundle("B1", true)}
                    style={{
                      padding: "0.8rem",
                      borderRadius: 10,
                      background: "#134e4a",
                      color: "white",
                      border: 0,
                      opacity: claimsAllowed ? 1 : 0.55,
                      cursor: claimsAllowed ? "pointer" : "not-allowed",
                    }}>
                    Race Isha and Kabir for B1
                  </button>
                )}
                {dispatchData.bundles.map((b) => (
                  <div
                    key={b.bundle_id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "0.75rem",
                      border: "1px solid #e2e8f0",
                      borderRadius: 8,
                      padding: "0.75rem 1rem",
                    }}
                  >
                    <div>
                      {reroute === b.bundle_id && (
                        <div style={{ color: "#115e59", fontWeight: 700 }}>
                          Suggested for {VOLUNTEERS[volunteerId] ?? volunteerId} · {rerouteReason(b.bundle_id, dispatchData, decisionsData?.zone_p_event)}
                        </div>
                      )}
                      <strong>{b.bundle_id}</strong> · {b.quantity} {b.item_type}s · {(dispatchData.points ?? dispatchData.collection_points ?? []).find(p => p.point_id === b.point_id)?.name ?? b.point_id} → {zoneName(b.destination_zone_id)}
                      <div style={{ fontSize: "0.82rem", color: "#475569" }}>
                        Status: <strong>{b.status}</strong>{b.volunteer_id ? ` by ${VOLUNTEERS[b.volunteer_id] ?? b.volunteer_id}` : ""}
                      </div>
                    </div>
                    {volunteerId !== "C1" && (b.status === "available" || (b.status === "claimed" && !b.revision)) &&
                    <button
                      onClick={() => handleClaimBundle(b.bundle_id)}
                      disabled={loading || actionBusy || !claimsAllowed}
                      style={{
                        padding: "0.45rem 0.85rem",
                        borderRadius: 8,
                        border: "1px solid #cbd5e1",
                        background: b.status === "claimed" ? "#f1f5f9" : "#0f172a",
                        color: b.status === "claimed" ? "#334155" : "#ffffff",
                        cursor: claimsAllowed ? "pointer" : "not-allowed",
                        opacity: claimsAllowed ? 1 : 0.55,
                        fontWeight: 600,
                      }}
                    >
                      {b.status === "claimed" ? `Try ${b.bundle_id} as ${VOLUNTEERS[volunteerId]} (conflict test)` : reroute === b.bundle_id ? `Accept ${b.bundle_id} as ${VOLUNTEERS[volunteerId]}` : `Reserve as ${VOLUNTEERS[volunteerId]}`}
                    </button>}
                  </div>
                ))}
              </div>
            ) : (
              <p>{loading ? "Loading…" : "Unavailable for this replay time."}</p>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

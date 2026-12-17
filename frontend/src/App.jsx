import React, { useCallback, useEffect, useRef, useState } from "react";

import catalogue from "../../backend/data/crops.json";
import ForecastBandChart from "./ForecastBandChart.jsx";
import {
  claimBundle,
  confirmAlert,
  fetchAlert,
  fetchDashboard,
  fetchDecisions,
  fetchDispatch,
  startRun,
} from "./apiClient.js";

const TABS = [
  { id: "cost-loss", label: "Cost-Loss Screen (Core)" },
  { id: "farmer", label: "Farmer Phone Mock (Deep)" },
  { id: "dashboard", label: "Community Dashboard (Deep)" },
  { id: "dispatch", label: "Shelter & Volunteer Dispatch (Thin)" },
];

const REPLAY_TICKS = [
  { iso: "2026-01-14T20:59:00+05:30", short: "20:59 (Pre-forecast)" },
  { iso: "2026-01-14T21:00:00+05:30", short: "21:00 IST" },
  { iso: "2026-01-14T21:15:00+05:30", short: "21:15 IST (Start)" },
  { iso: "2026-01-15T00:00:00+05:30", short: "00:00 IST (Model D)" },
  { iso: "2026-01-15T03:00:00+05:30", short: "03:00 IST (Revise)" },
  { iso: "2026-01-15T05:00:00+05:30", short: "05:00 IST (End)" },
];

const FARMER_PROFILES = [
  { farmerId: "F07", label: "Sita (F07) · Potato · Market" },
  { farmerId: "F08", label: "Mohan (F08) · Mustard (Demo placeholder) · North fields" },
  { farmerId: "F09", label: "Geeta (F09) · Wheat · Market" },
];

const STATE_STYLES = {
  OPEN: { bg: "#dcfce7", fg: "#166534" },
  WAITING: { bg: "#fef3c7", fg: "#92400e" },
  EXPIRED: { bg: "#fee2e2", fg: "#991b1b" },
  CLEARED: { bg: "#e0f2fe", fg: "#075985" },
  UNTIMED: { bg: "#e2e8f0", fg: "#334155" },
};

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

export default function App() {
  const [activeTab, setActiveTab] = useState("cost-loss");
  const [tickIndex, setTickIndex] = useState(2); // 21:15 IST default
  const [farmerId, setFarmerId] = useState("F07");
  const [volunteerId, setVolunteerId] = useState("V1");

  const [runMeta, setRunMeta] = useState(null);
  const [decisionsData, setDecisionsData] = useState(null);
  const [alertData, setAlertData] = useState(null);
  const [dashboardData, setDashboardData] = useState(null);
  const [dispatchData, setDispatchData] = useState(null);

  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState(null);
  const [actionNote, setActionNote] = useState("");

  const generation = useRef(0);
  const initialRequest = useRef(`start-${Date.now()}`);
  const currentTick = REPLAY_TICKS[tickIndex];

  const loadRunState = useCallback(async (runId, asOfIso, selectedFarmer) => {
    const generationId = ++generation.current;
    setLoading(true);
    setError(null);
    setDecisionsData(null);
    setAlertData(null);
    setDashboardData(null);
    setDispatchData(null);
    try {
      if (asOfIso === REPLAY_TICKS[0].iso) {
        throw { code: "FORECAST_UNAVAILABLE", message: "The first forecast arrives at 21:00 IST." };
      }
      const decRes = await fetchDecisions(runId, { asOf: asOfIso, farmerId: selectedFarmer });
      if (generationId !== generation.current) return;
      const [alertRes, dashRes, dispRes] = decRes.read_only ? [null, null, null] : await Promise.all([
        fetchAlert(runId, selectedFarmer.replace(/^F/, "A"), selectedFarmer),
        fetchDashboard(runId, asOfIso),
        fetchDispatch(runId, asOfIso),
      ]);
      if (generationId !== generation.current) return;
      setDecisionsData(decRes);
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
      if (generationId === generation.current) setLoading(false);
    }
  }, []);

  const initDemoRun = useCallback(
    async (reqId) => {
      setLoading(true);
      setError(null);
      setActionNote("");
      try {
        const meta = await startRun(reqId);
        setTickIndex(2);
        setFarmerId("F07");
        setVolunteerId("V1");
        setRunMeta(meta);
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
    initDemoRun(initialRequest.current);
  }, [initDemoRun]);

  useEffect(() => {
    if (!runMeta?.run_id) return;
    setActionNote("");
    loadRunState(runMeta.run_id, currentTick.iso, farmerId);
  }, [runMeta?.run_id, currentTick.iso, farmerId, loadRunState]);

  const handleConfirmDone = async () => {
    if (!runMeta?.run_id || !alertData) return;
    setActionBusy(true);
    setActionNote("");
    try {
      const conf = await confirmAlert(runMeta.run_id, alertData.alert_id, alertData.farmer_id);
      setActionNote(`Confirmed ${conf.alert_id} at ${formatIst(conf.confirmed_at)}.`);
      await loadRunState(runMeta.run_id, currentTick.iso, farmerId);
    } catch (err) {
      setError({ status: err.status, code: err.code, message: err.message, retryable: err.retryable });
    } finally {
      setActionBusy(false);
    }
  };

  const handleClaimBundle = async (bundleId) => {
    if (!runMeta?.run_id) return;
    setActionBusy(true);
    setActionNote("");
    try {
      const res = await claimBundle(runMeta.run_id, bundleId, volunteerId);
      setActionNote(`Claimed ${res.bundle_id} as ${res.volunteer_id} at ${formatIst(res.claimed_at)}.`);
      await loadRunState(runMeta.run_id, currentTick.iso, farmerId);
    } catch (err) {
      if (err.code === "ALREADY_CLAIMED") {
        setActionNote(
          err.alternativeBundleId
            ? `409 Conflict: ${bundleId} already claimed. Rerouted suggestion: ${err.alternativeBundleId}.`
            : `409 Conflict: ${bundleId} already claimed and no fallback bundles remain.`
        );
      } else {
        setError({ status: err.status, code: err.code, message: err.message, retryable: err.retryable });
      }
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 980, margin: "1.5rem auto", padding: "0 1rem", color: "#0f172a" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        <div>
          <h1 style={{ margin: 0 }}>Pehle (पहले): Cold-Night Decision Engine</h1>
          <p style={{ margin: "0.35rem 0 0", color: "#475569", fontSize: "0.92rem" }}>
            Replay Mode · Simulated forecast &amp; community run ({runMeta?.run_id || "connecting..."})
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <span
            style={{
              padding: "0.3rem 0.65rem",
              borderRadius: 999,
              fontSize: "0.8rem",
              fontWeight: 600,
              background: "#dbeafe",
              color: "#1e40af",
            }}
          >
            REPLAY MODE · SCHEDULE DISABLED
          </span>
          <button
            onClick={() => initDemoRun(`reset-${Date.now()}`)}
            disabled={loading || actionBusy}
            style={{
              padding: "0.45rem 0.85rem",
              borderRadius: 8,
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            Reset demo
          </button>
        </div>
      </header>

      {/* Replay Slider & Clock Metadata */}
      <section style={{ padding: "0.9rem 1rem", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, marginBottom: "1rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "0.75rem", marginBottom: "0.5rem" }}>
          <div>
            <strong>Local Time:</strong> {formatIst(decisionsData?.as_of || currentTick.iso)}
          </div>
          <div>
            <strong>Data Age:</strong>{" "}
            {decisionsData ? `${decisionsData.age_minutes} min old` : "Unavailable"}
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
            value={tickIndex}
            onChange={(e) => setTickIndex(Number(e.target.value))}
            style={{ flex: 1, minWidth: 220 }}
          />
          <span style={{ fontSize: "0.88rem", color: "#334155", minWidth: 165 }}>{currentTick.short}</span>
        </div>
      </section>

      {decisionsData?.read_only && (
        <p role="status">Read-only preview. Return to {formatIst(decisionsData.cursor)} or later to see current actions.</p>
      )}
      {error && (
        <div
          role="alert"
          style={{
            padding: "0.85rem 1rem",
            borderRadius: 8,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            color: "#991b1b",
            marginBottom: "1rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <div>
            <strong>{error.code}:</strong> {error.message}
          </div>
          {error.retryable && runMeta?.run_id && (
            <button
              onClick={() => loadRunState(runMeta.run_id, currentTick.iso, farmerId)}
              style={{
                padding: "0.35rem 0.75rem",
                borderRadius: 6,
                border: "1px solid #fca5a5",
                background: "#ffffff",
                color: "#991b1b",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              Retry
            </button>
          )}
        </div>
      )}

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

      {/* Navigation Tabs */}
      <nav style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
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
              <h2 style={{ margin: 0 }}>Shared Forecast &amp; Cost-Loss Thresholds</h2>
              <label style={{ fontSize: "0.9rem" }}>
                Farmer / Crop:{" "}
                <select value={farmerId} onChange={(e) => setFarmerId(e.target.value)} style={{ padding: "0.3rem 0.5rem" }}>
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
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Crop Event Likelihood (p)</div>
                    <strong style={{ fontSize: "1.25rem" }}>{decisionsData.p_event.toFixed(2)}</strong>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Zone air p: {decisionsData.zone_p_event.toFixed(2)}</div>
                  </div>
                  <div style={{ padding: "0.75rem", background: "#f8fafc", borderRadius: 8 }}>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Crop &amp; Stage</div>
                    <strong style={{ fontSize: "1.05rem" }}>
                      {decisionsData.crop} ({decisionsData.stage.replaceAll("_", " ")})
                    </strong>
                    <div style={{ fontSize: "0.78rem", color: "#64748b" }}>Boundary: {decisionsData.damage_threshold_c}°C</div>
                  </div>
                </div>

                <ForecastBandChart data={decisionsData} />

                <h3 style={{ marginBottom: "0.5rem" }}>Audience Thresholds &amp; Decision Timing (p &gt; C/L)</h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))", gap: "0.85rem" }}>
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
                          <strong>Threshold C/L:</strong> {d.threshold.toFixed(2)} ({d.cost_weight}/{d.loss_weight}) ·{" "}
                          <strong>p:</strong> {d.p_event.toFixed(2)} · <strong>Basis:</strong> {d.basis}
                        </p>
                        <p style={{ margin: "0.35rem 0", fontSize: "0.86rem" }}>
                          <strong>Decision time:</strong>{" "}
                          {d.first_crossing ? formatIst(d.first_crossing) : "No crossing yet"}
                        </p>
                        {d.action_window && (
                          <p style={{ margin: "0.35rem 0", fontSize: "0.84rem", color: "#0f766e" }}>
                            <strong>Action window:</strong> {formatIst(d.action_window.start)} → {formatIst(d.action_window.end)}
                            <br />
                            {d.action_window.action}
                          </p>
                        )}
                        <p style={{ margin: "0.45rem 0 0", fontSize: "0.82rem", color: "#475569" }}>
                          {d.sensitivity_note || d.crossing_reason || d.reason}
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

        {activeTab === "farmer" && (
          <div>
            <h2>Farmer Phone Mock · Alert {alertData?.alert_id || "—"}</h2>
            {alertData ? (
              <div style={{ maxWidth: 360, border: "6px solid #0f172a", borderRadius: 28, padding: "1.25rem", background: "#ffffff" }} lang="hi">
                <div style={{ fontSize: "0.78rem", color: "#64748b", fontWeight: 600 }}>
                  PEHLE · {alertData.farmer_name} ({alertData.farmer_id}) · {alertData.crop}
                </div>
                <h3 style={{ margin: "0.5rem 0" }}>आलू की फसल पर पाले की आशंका</h3>
                <div style={{ background: "#fef3c7", color: "#78350f", padding: "0.75rem", borderRadius: 10, margin: "0.75rem 0" }}>
                  <strong>Action by {formatIst(alertData.action_by)}</strong>
                  <p style={{ margin: "0.35rem 0 0" }}>{alertData.text}</p>
                </div>
                <button disabled style={{ width: "100%", padding: "0.6rem", borderRadius: 8, border: "1px solid #cbd5e1", marginBottom: "0.5rem" }}>
                  {alertData.audio_url ? "Play Hindi Audio" : "ऑडियो उपलब्ध नहीं है (Text fallback active)"}
                </button>
                <button
                  onClick={handleConfirmDone}
                  disabled={loading || actionBusy || alertData.status === "CONFIRMED"}
                  style={{
                    width: "100%",
                    padding: "0.7rem",
                    borderRadius: 8,
                    border: "none",
                    background: alertData.status === "CONFIRMED" ? "#94a3b8" : "#146454",
                    color: "#ffffff",
                    fontWeight: 700,
                    cursor: alertData.status === "CONFIRMED" ? "default" : "pointer",
                  }}
                >
                  {alertData.status === "CONFIRMED" ? "पुष्टि दर्ज हो गई (CONFIRMED)" : "सलाह देख ली · हो गया (Done)"}
                </button>
                <p style={{ fontSize: "0.82rem", color: "#475569", marginTop: "0.6rem" }}>
                  Status: <strong>{alertData.status}</strong>
                </p>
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
                <p>
                  <strong>{dashboardData.confirmed} / {dashboardData.total}</strong> farmers confirmed ·{" "}
                  <strong>{dashboardData.follow_up.length}</strong> pending follow-up
                </p>
                <progress max={dashboardData.total} value={dashboardData.confirmed} style={{ width: "100%", height: 18 }} />
                <h3 style={{ marginTop: "1rem" }}>Follow-up Queue</h3>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                  <thead>
                    <tr style={{ borderBottom: "1px solid #cbd5e1" }}>
                      <th style={{ padding: "0.5rem 0.25rem" }}>Farmer</th>
                      <th>Zone</th>
                      <th>Alert</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboardData.follow_up.map((row) => (
                      <tr key={row.alert_id} style={{ borderBottom: "1px solid #e2e8f0" }}>
                        <td style={{ padding: "0.5rem 0.25rem" }}>{row.name} ({row.farmer_id})</td>
                        <td>{row.zone}</td>
                        <td>{row.alert_id}</td>
                        <td>{row.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <h3 style={{ marginTop: "1rem" }}>Simulated Alert History</h3>
                <ul>
                  {dashboardData.history.map((h) => (
                    <li key={h.night}>
                      {h.night}: <strong>{h.outcome}</strong> {h.simulated ? "(simulated)" : ""}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{loading ? "Loading…" : "Unavailable for this replay time."}</p>
            )}
          </div>
        )}

        {activeTab === "dispatch" && (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
              <h2 style={{ margin: 0 }}>Shelter &amp; Volunteer Dispatch ({dispatchData?.state || "SCRIPTED"})</h2>
              <label style={{ fontSize: "0.9rem" }}>
                Acting as Volunteer:{" "}
                <select value={volunteerId} onChange={(e) => setVolunteerId(e.target.value)} style={{ padding: "0.3rem 0.5rem" }}>
                  <option value="V1">Isha (V1)</option>
                  <option value="V2">Kabir (V2)</option>
                </select>
              </label>
            </div>
            {dispatchData ? (
              <div style={{ display: "grid", gap: "0.75rem", marginTop: "1rem" }}>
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
                      <strong>{b.bundle_id}</strong> · {b.quantity} {b.item_type}s · Point {b.point_id} → {b.destination_zone_id}
                      <div style={{ fontSize: "0.82rem", color: "#475569" }}>
                        Status: <strong>{b.status}</strong>{b.volunteer_id ? ` by ${b.volunteer_id}` : ""}
                      </div>
                    </div>
                    <button
                      onClick={() => handleClaimBundle(b.bundle_id)}
                      disabled={loading || actionBusy}
                      style={{
                        padding: "0.45rem 0.85rem",
                        borderRadius: 8,
                        border: "1px solid #cbd5e1",
                        background: b.status === "claimed" ? "#f1f5f9" : "#0f172a",
                        color: b.status === "claimed" ? "#334155" : "#ffffff",
                        cursor: "pointer",
                        fontWeight: 600,
                      }}
                    >
                      {b.status === "claimed" ? `Test Claim Conflict (${volunteerId})` : `Claim as ${volunteerId}`}
                    </button>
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

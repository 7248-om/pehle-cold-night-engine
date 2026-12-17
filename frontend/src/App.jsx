import React, { useState } from "react";

import catalogue from "../../backend/data/crops.json";

const TABS = [
  { id: "cost-loss", label: "Cost-Loss Screen (Core)" },
  { id: "farmer", label: "Farmer Phone Mock (Deep)" },
  { id: "dashboard", label: "Community Dashboard (Deep)" },
  { id: "dispatch", label: "Shelter & Volunteer Dispatch (Thin)" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState("cost-loss");
  const [replayHour, setReplayHour] = useState("21:00");

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 960, margin: "2rem auto", padding: "0 1rem" }}>
      <header style={{ marginBottom: "1.5rem" }}>
        <h1>Pehle (पहले): Cold-Night Decision Engine</h1>
        <p style={{ color: "#475569" }}>
          Repo scaffold ready — wire views to <code>backend/data</code> snapshots and AWS API Gateway endpoints.
        </p>
      </header>

      <section style={{ padding: "0.75rem 1rem", background: "#f8fafc", borderRadius: 8, marginBottom: "1rem" }}>
        <strong>Demo Replay Clock:</strong> {replayHour}{" "}
        <input
          type="range"
          min={0}
          max={3}
          step={1}
          value={["21:00", "00:00", "03:00", "05:00"].indexOf(replayHour)}
          onChange={(e) => setReplayHour(["21:00", "00:00", "03:00", "05:00"][Number(e.target.value)])}
        />
      </section>

      <nav style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1.5rem" }}>
        {TABS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              padding: "0.5rem 0.9rem",
              borderRadius: 6,
              border: "1px solid #cbd5e1",
              background: activeTab === tab.id ? "#0f172a" : "#ffffff",
              color: activeTab === tab.id ? "#ffffff" : "#0f172a",
              cursor: "pointer",
            }}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      <section style={{ border: "1px dashed #cbd5e1", borderRadius: 8, padding: "1.5rem" }}>
        {activeTab === "cost-loss" ? (
          <>
            <h2>Crop screening references</h2>
            <p>{catalogue._notice}</p>
            <p>Wheat screening requires three consecutive hourly readings at or below the boundary to span two hours.</p>
            {catalogue.crops.map((rule) => (
              <article key={rule.crop}>
                <h3>{rule.crop} · {rule.stage.replaceAll("_", " ")}</h3>
                <strong>{rule.damage_threshold_c}°C · {rule.is_demo_placeholder ? "Demo placeholder" : "Reference boundary"}</strong>
                <p>{rule.evidence} <a href={rule.source}>View source</a></p>
              </article>
            ))}
          </>
        ) : (
        <p>Active view placeholder: <strong>{activeTab}</strong> at replay hour <strong>{replayHour}</strong>.</p>
        )}
      </section>
    </main>
  );
}

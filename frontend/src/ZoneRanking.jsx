import React from "react";
import { rankZones } from "./zoneRanking.js";
import "./zones.css";

export default function ZoneRanking({ dispatch, forecast }) {
  const exposure = forecast?.zone_p_event;
  const rows = rankZones(dispatch, exposure);
  if (!rows.length) return <p role="status">Zone estimates unavailable. Check forecast and shelter data.</p>;
  const total = field => rows.reduce((sum, row) => sum + row[field], 0);
  return (
    <section className="zones" aria-label="Zone priorities">
      <div className="zone-head">
        <h3>Zone priorities</h3>
        <span>Simulated · {total("arrivals")} expected arrivals</span>
      </div>
      <p>Estimated local shortages · <strong>{total("bedGap")} beds</strong> and <strong>{total("blanketGap")} blankets</strong></p>
      <ol>
        {rows.map((row, index) => (
          <li key={row.id} data-risk={row.risk}>
            <div className="zone-head">
              <strong>#{index + 1} {row.name}</strong>
              <span>{row.risk} · {row.score}/100</span>
            </div>
            <p>{row.arrivals} arrivals · Vulnerability {row.vulnerability.toFixed(2)}</p>
            <div className="zone-head"><span>{row.beds} free beds</span><strong>{row.bedGap} short</strong></div>
            <div className="zone-head"><span>{row.blankets} blankets on site</span><strong>{row.blanketGap} short</strong></div>
          </li>
        ))}
      </ol>
      <details>
        <summary>How priorities are estimated</summary>
        <p>All zones share a cold exposure score of {exposure.toFixed(2)} based on air temperatures at or below {forecast.zone_threshold_c}°C.
          Exposure and vulnerability each contribute up to 30 points. The average share of arrivals missing a bed or blanket contributes up to 40.</p>
        <p>High starts at 65 and moderate at 40. Each arrival needs one bed and one blanket.
          Collection stock and bundles in transit do not count as shelter supplies.</p>
      </details>
    </section>
  );
}

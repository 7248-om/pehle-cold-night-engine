import React from "react";
import december from "../../backend/data/khandauli.forecast.json";
import { forecastSummary } from "./warmNight.js";

const day = iso => iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—";

// Does it cry wolf? A warm night through the same rules gives no alerts (T3.3, light version).
export default function WarmNight() {
  const s = forecastSummary(december);
  return (
    <details className="compare warm-night">
      <summary><strong>Does it cry wolf on a mild night?</strong></summary>
      <p>
        The repository also holds a saved {s.source} forecast for Khandauli, fetched {day(s.fetchedAt)}.
        Across its {s.modelCount} models the lowest air temperature is <strong>{s.airMinC}°C</strong>, well above
        every crop boundary used here (−1.1°C to 1°C).
      </p>
      <p>
        Run through the same engine, <strong>none</strong> of the farmer, shelter or volunteer cutoffs is crossed and no farmer alert is written.
        Check it yourself: <code>backend/.venv/bin/python backend/showcase.py</code> prints
        a line starting “December forecast” that ends “zero triggers”. Saved output: <code>docs/evidence/showcase.txt</code>.
      </p>
      <small>This forecast is not part of the replay timeline above, which is a synthetic cold night.</small>
    </details>
  );
}

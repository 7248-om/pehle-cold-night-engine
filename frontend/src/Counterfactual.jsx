import React from "react";

const LABELS = { farmer: "Farmer reviews crop advice" };
const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
const percent = value => (value * 100).toFixed(1) + "%";

export default function Counterfactual({ forecast }) {
  const rule = forecast.single_rule;
  if (!rule) return null;
  const single = rule.first_trigger ? clock.format(new Date(rule.first_trigger)) + " IST" : "No trigger";
  return (
    <section className="compare" aria-label="Single cold-night rule compared with Pehle">
      <h3>One cold alarm, or one that knows the crop?</h3>
      <table>
        <thead>
          <tr><th scope="col">Action</th><th scope="col">Single cold-night rule</th><th scope="col">Pehle</th></tr>
        </thead>
        <tbody>
          {forecast.decisions.map(d => (
            <tr key={d.audience}>
              <th scope="row">{LABELS[d.audience]}</th>
              <td>{single}</td>
              <td data-open={Boolean(d.first_crossing)}>
                {d.first_crossing ? clock.format(new Date(d.first_crossing)) + " IST"
                  : `Not yet · needs more than ${percent(d.threshold)}`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        Illustrative comparison. The single rule rings once any model’s 2 m air temperature
        reaches {rule.boundary_c}°C. Pehle uses the same simulated forecasts with the crop boundary and a cost-loss cutoff.
      </p>
    </section>
  );
}

// One ordinary cold alarm beside Pehle's deadline for each of Sita's fields, from the same stored forecasts.
import React, { useEffect, useState } from "react";
import { capturesUpTo, fieldDeadlines } from "./alarmCompare.js";
import { fetchFieldPlan } from "./apiClient.js";
import { CROP_META, formatTime12 } from "./copy.js";
import { useLang } from "./langContext.jsx";

export default function Counterfactual({ runId, forecast }) {
  const { lang } = useLang();
  const say = (en, hi) => lang === "en" ? en : hi;
  const [rows, setRows] = useState([]);
  const asOf = forecast.as_of, rang = forecast.single_rule?.first_trigger;

  useEffect(() => {
    if (!runId || !rang) { setRows([]); return undefined; }
    let current = true;
    Promise.all(capturesUpTo(asOf).map(at => fetchFieldPlan(runId, { asOf: at })))
      .then(plans => { if (current) setRows(fieldDeadlines(plans)); })
      .catch(() => { if (current) setRows([]); });
    return () => { current = false; };
  }, [runId, asOf, rang]);

  if (!rang || !rows.length) return null;
  const time = formatTime12;
  const name = row => CROP_META[row.crop]?.[lang === "en" ? "en" : "hi"] ?? row.crop;
  const moved = rows.find(r => r.was);
  return (
    <section className="compare" aria-labelledby="compare-title" data-testid="alarm-compare">
      <h3 id="compare-title">{say("One cold alarm, or a plan for each field?", "सबके लिए एक अलार्म, या हर खेत की योजना?")}</h3>
      <p className="compare-lead">
        {say(`Both notice the cold at ${time(rang)}. An ordinary alarm stops there.`,
          `ठंड का पता दोनों को ${time(rang)} पर चलता है। साधारण अलार्म वहीं रुक जाता है।`)}{" "}
        {moved && <strong>{say(`When the ${time(moved.forecast)} forecast arrived, Pehle moved the ${name(moved).toLowerCase()} deadline from ${time(moved.was.by)} to ${time(moved.by)}.`,
          `${time(moved.forecast)} का पूर्वानुमान आने पर पहले ने ${name(moved)} का समय ${time(moved.was.by)} से बदलकर ${time(moved.by)} किया।`)}</strong>}
      </p>
      <table>
        <thead><tr>
          <th scope="col">{say("Sita’s field", "सीता का खेत")}</th>
          <th scope="col">{say("Ordinary alarm", "साधारण अलार्म")}</th>
          <th scope="col">{say("Pehle", "पहले")}</th>
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.id}>
          <th scope="row">{CROP_META[row.crop]?.icon} {name(row)}</th>
          <td>{say(`“It is cold” at ${time(rang)}`, `${time(rang)}: “ठंड है”`)}</td>
          <td data-open={Boolean(row.by)}>
            {row.by && Date.parse(row.by) <= Date.parse(asOf) ? say(`Covering had to finish by ${time(row.by)}`, `ढकने का आख़िरी समय ${time(row.by)} था`)
              : row.by ? say(`If covering, finish by ${time(row.by)}`, `ढकना हो तो ${time(row.by)} तक पूरा करें`)
              : row.frost ? say("Too late to cover in this forecast", "इस पूर्वानुमान में ढकने का समय निकल गया")
                : say("No frost work needed in this forecast", "इस पूर्वानुमान में पाले से बचाव की ज़रूरत नहीं")}
            {row.was && <small>{say(`Was ${time(row.was.by)} in the ${time(row.was.forecast)} forecast`,
              `${time(row.was.forecast)} के पूर्वानुमान में ${time(row.was.by)} था`)}</small>}
          </td>
        </tr>)}</tbody>
      </table>
      <p>
        {say(`Illustrative comparison on simulated forecasts. The ordinary alarm rings once, when any model’s air temperature reaches ${forecast.single_rule.boundary_c}°C. My field shows which work fits the people and pump hours available.`,
          `नकली पूर्वानुमान पर उदाहरण। साधारण अलार्म एक बार बजता है, जब किसी मॉडल में हवा का तापमान ${forecast.single_rule.boundary_c}°C तक पहुँचे। कौन सा काम हो पाएगा, यह “मेरा खेत” में देखें।`)}
        {rows.filter(r => r.placeholder).map(r => " " + say(`${name(r)} danger level: demo placeholder.`, `${name(r)} की खतरे की सीमा: केवल डेमो के लिए।`))}
      </p>
    </section>
  );
}

import React, { useId } from "react";
import { compareImpact } from "../impactSummary.js";
import { money } from "../fieldPlan.js";
import { useLang } from "../langContext.jsx";

function signed(value, suffix = "") {
  if (value === 0) return `0${suffix}`;
  return `${value > 0 ? "+" : ""}${value}${suffix}`;
}

export default function ImpactDashboard({ night }) {
  const { lang, real } = useLang();
  const titleId = useId();
  const say = (en, hi) => lang === "en" ? en : hi;
  const impact = compareImpact(night);
  if (!impact.hasPlan) return null;

  const { original, revised, deltas, isComparison, revisedLabel } = impact;
  const labelRevised = revisedLabel === "proposed"
    ? say("Proposed revision", "प्रस्तावित बदलाव")
    : `${say("Revised", "संशोधित")} (${revised?.planId})`;

  return (
    <section className="card stack impact-dashboard" aria-labelledby={titleId} data-testid="impact-dashboard">
      <div>
        <h3 id={titleId}>{real ? say("Original vs. revised plan impact (estimate)", "मूल बनाम नई योजना का अंतर (अनुमान)")
          : say("Original vs. revised plan impact (simulated)", "मूल बनाम नई योजना का अंतर (अभ्यास)")}</h3>
        <p className="small muted">{say(
          "Reconciled directly with the printable report below. Placeholder costs only — makes no claim about actual crop losses prevented.",
          "नीचे दी गई प्रिंट रिपोर्ट से बिल्कुल मेल खाता है। खर्च केवल उदाहरण हैं — यह वास्तविक फसल नुकसान रुकने का दावा नहीं करता।"
        )}</p>
      </div>

      <div className="impact-grid">
        <article className="impact-card" data-plan="original">
          <h4>{say("Original", "मूल")} ({original.planId})</h4>
          <dl>
            <div><dt>{say("Fields scheduled", "तय खेत")}</dt><dd>{original.fieldsScheduled}</dd></div>
            <div><dt>{say("Pump hours", "पंप घंटे")}</dt><dd>{original.pumpH} h</dd></div>
            <div><dt>{say("Estimated cash spending", "अनुमानित नकद खर्च")}</dt>
              <dd>{money(original.cashSpendInr)} <span className="small muted">({money(original.actionCostInr)} + {money(original.fuelInr)} {say("diesel", "डीज़ल")})</span></dd></div>
            <div><dt>{say("Estimated benefit before diesel", "डीज़ल से पहले अनुमानित लाभ")}</dt><dd>{money(original.benefitBeforeDieselInr)}</dd></div>
          </dl>
        </article>

        {isComparison && (
          <article className="impact-card" data-plan="revised">
            <h4>{labelRevised}</h4>
            <dl>
              <div><dt>{say("Fields scheduled", "तय खेत")}</dt>
                <dd>{revised.fieldsScheduled} <span className="small muted">({signed(deltas.fieldsScheduled)})</span></dd></div>
              <div><dt>{say("Pump hours", "पंप घंटे")}</dt>
                <dd>{revised.pumpH} h <span className="small muted">({signed(deltas.pumpH, " h")})</span></dd></div>
              <div><dt>{say("Estimated cash spending", "अनुमानित नकद खर्च")}</dt>
                <dd>{money(revised.cashSpendInr)} <span className="small muted">({money(revised.actionCostInr)} + {money(revised.fuelInr)} {say("diesel", "डीज़ल")})</span></dd></div>
              <div><dt>{say("Estimated benefit before diesel", "डीज़ल से पहले अनुमानित लाभ")}</dt>
                <dd>{money(revised.benefitBeforeDieselInr)} <span className="small muted">({deltas.benefitBeforeDieselInr >= 0 ? "+" : ""}{money(deltas.benefitBeforeDieselInr)})</span></dd></div>
            </dl>
          </article>
        )}
      </div>
    </section>
  );
}

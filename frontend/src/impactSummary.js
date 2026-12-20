// Reconciled simulated impact helpers shared by ImpactDashboard and FarmReport (Phase 3).
// Mirrors placeholder unit costs in backend/data/fields.demo.json and backend/src/pehle_engine/farm_options.py.

export const DEMO_ACTION_COST_INR = {
  A: { irrigate: 400, cover: 1500 },
  B: { irrigate: 600, cover: 2000 },
  C: { irrigate: 800, cover: 2500 },
};

export const DEMO_DIESEL_RATE_L_PER_H = 2;
export const DEMO_FUEL_PRICE_INR_PER_L = 90;

function taskPumpHours(task) {
  if (!task || task.action !== "irrigate") return 0;
  if (typeof task.pump_minutes === "number" && Number.isFinite(task.pump_minutes)) {
    return Math.round((task.pump_minutes / 60) * 100) / 100;
  }
  if (task.by && task.stop) {
    const start = Date.parse(task.by);
    const stop = Date.parse(task.stop);
    if (Number.isFinite(start) && Number.isFinite(stop) && stop > start) {
      return Math.round(((stop - start) / 3600000) * 100) / 100;
    }
  }
  return 0;
}

export function summarizePlan(entry) {
  const tasks = Array.isArray(entry?.tasks) ? entry.tasks : [];
  let pumpH = 0;
  let actionCostInr = 0;
  for (const task of tasks) {
    pumpH += taskPumpHours(task);
    actionCostInr += task.cost_inr ?? DEMO_ACTION_COST_INR[task.field_id]?.[task.action] ?? 0;
  }
  pumpH = Math.round(pumpH * 100) / 100;
  const fuelL = Math.round(pumpH * DEMO_DIESEL_RATE_L_PER_H * 100) / 100;
  const fuelInr = Math.round(fuelL * DEMO_FUEL_PRICE_INR_PER_L);
  return {
    planId: entry?.plan_id ?? "—",
    at: entry?.at ?? null,
    forecast: entry?.forecast_fetched_at ?? null,
    conservative: Boolean(entry?.conservative),
    outage: entry?.outage ?? null,
    tasks,
    fieldsScheduled: tasks.length,
    pumpH,
    actionCostInr,
    fuelL,
    fuelInr,
    cashSpendInr: actionCostInr + fuelInr,
    benefitBeforeDieselInr: entry?.benefit ?? 0,
  };
}

export function compareImpact(night) {
  const revisions = (night?.plan_history ?? []).map(summarizePlan);
  const original = revisions[0] ?? null;
  let revised = null;
  let revisedLabel = "revised";
  if (night?.proposal && original) {
    revised = summarizePlan({
      plan_id: "Proposed",
      tasks: night.proposal.tasks,
      benefit: night.proposal.benefit,
      conservative: night.conservative,
    });
    revisedLabel = "proposed";
  } else if (revisions.length > 1) {
    revised = revisions[revisions.length - 1];
  }
  const deltas = original && revised
    ? {
      fieldsScheduled: revised.fieldsScheduled - original.fieldsScheduled,
      pumpH: Math.round((revised.pumpH - original.pumpH) * 100) / 100,
      cashSpendInr: revised.cashSpendInr - original.cashSpendInr,
      benefitBeforeDieselInr: revised.benefitBeforeDieselInr - original.benefitBeforeDieselInr,
    }
    : null;
  return {
    simulated: true,
    hasPlan: Boolean(original),
    isComparison: Boolean(original && revised),
    original,
    revised,
    revisedLabel,
    deltas,
    revisions,
  };
}

const ACTION_EN = { irrigate: "pump", cover: "cover" };
const ACTION_HI = { irrigate: "पंप", cover: "ढकें" };

// One plain sentence answering: which field acts first, which field waits, and why.
export function waitingFieldLine(fields, plan, lang = "en", names) {
  const chosen = plan?.chosen ?? [];
  const skipped = (plan?.skipped ?? []).filter(s => s.reason !== "no_window");
  const isEn = lang === "en";
  const called = id => names?.[id] ?? (isEn ? `Field ${id}` : `खेत ${id}`);
  if (!chosen.length && !skipped.length) {
    return isEn
      ? "No field crosses a frost screen in this forecast."
      : "इस पूर्वानुमान में कोई खेत सीमा से नीचे नहीं है।";
  }
  const firstParts = chosen.map(o =>
    `${called(o.field_id)} (${(isEn ? ACTION_EN : ACTION_HI)[o.action] ?? o.action})`
  );
  const waitParts = skipped.map(s => {
    const reason = s.binding_constraint === "pump_only"
      ? (isEn ? "pump hours short" : "पंप घंटे कम")
      : s.binding_constraint === "crew_only"
        ? (isEn ? "crew hours short" : "काम के घंटे कम")
        : s.binding_constraint === "both_crew_and_pump"
          ? (isEn ? "crew and pump hours short" : "काम और पंप घंटे कम")
          : s.binding_constraint === "pump_window"
            ? (isEn ? "pump outage overlaps window" : "पंप बंद समय टकराया")
            : s.reason === "too_late"
              ? (isEn ? "start time passed" : "समय निकल चुका")
              : s.reason === "negative_benefit"
                ? (isEn ? "cost exceeds illustrative benefit" : "खर्च अनुमानित लाभ से ज़्यादा")
                : (isEn ? "resources or timing short" : "संसाधन या समय कम");
    return `${called(s.field_id)} (${reason})`;
  });
  const segments = [];
  if (firstParts.length) segments.push(isEn ? `Scheduled: ${firstParts.join(", ")}.` : `तय काम: ${firstParts.join(", ")}।`);
  if (waitParts.length) segments.push(isEn ? `Waiting: ${waitParts.join(", ")}.` : `प्रतीक्षा में: ${waitParts.join(", ")}।`);
  return segments.join(" ");
}

// Pure helpers for the read-only farm comparison (A01, A02, A03, A05), the synthetic
// farm map (B01), the plan revision comparison (B03) and the printable report (B05).
import { money } from "./fieldPlan.js";

export const STRATEGIES = {
  recommended: { en: "Recommended", hi: "सुझाई गई योजना" },
  budget: { en: "Budget", hi: "कम खर्च" },
  conservative: { en: "Conservative", hi: "सुरक्षित" },
};

export const SCENARIOS = {
  no_action: { en: "No action", hi: "कुछ न करें" },
  overnight_irrigation: { en: "Pump all night", hi: "पूरी रात पंप" },
  greedy: { en: "Greedy", hi: "क्रम से चयन" },
  recommended: { en: "Recommended", hi: "सुझाई गई योजना" },
  conservative: { en: "Conservative", hi: "सुरक्षित" },
};

const ACTIONS = { irrigate: { en: "pump", hi: "पंप" }, cover: { en: "cover", hi: "ढकें" } };

export function taskList(tasks, lang = "en", names) {
  if (!tasks?.length) return lang === "en" ? "Nothing" : "कुछ नहीं";
  return tasks.map(t => `${names?.[t.field_id] ?? t.field_id} ${ACTIONS[t.action]?.[lang] ?? t.action}`).join(" · ");
}

// Total cash out for a scenario: placeholder action cost plus diesel at the placeholder price.
export const spend = row => row.action_cost_inr + row.fuel_inr;

export function scenarioRows(scenarios, lang = "en", names) {
  return scenarios.map(row => ({
    key: row.scenario,
    label: SCENARIOS[row.scenario]?.[lang] ?? row.scenario,
    tasks: taskList(row.tasks, lang, names),
    cost: money(row.action_cost_inr),
    fuel: `${row.fuel_l} L · ${money(row.fuel_inr)}`,
    work: `${row.crew_h} / ${row.pump_h}`,
    benefit: money(row.net_benefit_inr),
    feasible: row.feasible,
  }));
}

// Pump outage choices for the read-only what-if: whole hours from 9 PM to 7 AM.
export const OUTAGES = ["22:00-00:00", "00:00-02:00", "01:00-03:00", "03:00-05:00", "05:00-07:00"];

// Phase 1.2: helpers so editing unrelated resources preserves split pump intervals unless explicitly replaced.
export function pumpHoursTotal(windows) {
  let minutes = 0;
  for (const w of windows ?? []) {
    const start = Date.parse(w.from);
    const stop = Date.parse(w.to);
    if (Number.isFinite(start) && Number.isFinite(stop) && stop > start) {
      minutes += Math.round((stop - start) / 60000);
    }
  }
  return Math.round((minutes / 60) * 100) / 100;
}

export function formatPumpWindows(windows, lang = "en") {
  if (!windows?.length) return lang === "en" ? "No pump hours" : "पंप उपलब्ध नहीं";
  return windows.map(w => `${w.from.slice(11, 16)}–${w.to.slice(11, 16)}`).join(", ") + " IST";
}

export function resolvePumpWindows({ existingWindows = [], pumpEnabled, replaceSplit = false, fromIso, toIso }) {
  if (!pumpEnabled) return [];
  if (existingWindows.length > 1 && !replaceSplit) {
    return existingWindows.map(w => ({ from: w.from, to: w.to }));
  }
  return [{ from: fromIso, to: toIso }];
}

// "01:00-03:00" on the night of `night` (YYYY-MM-DD, the evening date) as ISO times.
export function outageTimes(span, night) {
  const [from, to] = span.split("-");
  const at = clock => {
    const date = new Date(night + "T00:00:00Z");
    if (Number(clock.slice(0, 2)) < 12) date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0, 10) + "T" + clock + ":00+05:30";
  };
  return { from: at(from), to: at(to) };
}

export function adviceText(advice, lang = "en", names) {
  if (!advice) return "";
  if (!advice.found) {
    return lang === "en" ? `No extra crew or pump time up to ${advice.bound_h} h protects another field.`
      : `${advice.bound_h} घंटे तक ज़्यादा लोग या पंप समय से भी कोई और खेत नहीं बचता।`;
  }
  const adds = advice.adds.map(a => `${names?.[a.field_id] ?? a.field_id} ${ACTIONS[a.action]?.[lang] ?? a.action}`).join(", ");
  const parts = lang === "en"
    ? [`Add ${advice.extra_crew_h} crew h and ${advice.extra_pump_h} pump h to include ${adds}`,
       `(+${money(advice.benefit_gain_inr)} before diesel, illustrative).`]
    : [`${advice.extra_crew_h} घंटे काम और ${advice.extra_pump_h} घंटे पंप और हों तो ${adds} भी हो सकता है`,
       `(+${money(advice.benefit_gain_inr)} डीज़ल से पहले, अनुमानित)।`];
  if (!advice.crew_only_works && !advice.pump_only_works) {
    parts.push(lang === "en" ? "Neither resource alone is enough." : "केवल एक संसाधन बढ़ाना काफ़ी नहीं है।");
  }
  return parts.join(" ");
}

// Synthetic farm map: low field at the bottom of the slope, high field at the top.
const SLOT = { low: { x: 20, y: 120 }, middle: { x: 150, y: 70 }, high: { x: 280, y: 20 } };
export function mapPlots(fields, plan) {
  // Fields on the same kind of ground share its row.
  const row = position => fields.filter(f => f.position === position);
  return fields.map(field => {
    const same = row(field.position), slot = 360 / same.length;
    const place = same.length > 1 && { x: 20 + same.indexOf(field) * slot, width: Math.min(100, slot - 8) };
    const choice = plan?.chosen?.find(o => o.field_id === field.field_id);
    const skip = plan?.skipped?.find(o => o.field_id === field.field_id);
    return {
      id: field.field_id,
      crop: field.crop,
      position: field.position,
      ...(SLOT[field.position] ?? SLOT.middle), ...place,
      atRisk: field.windows.length > 0,
      models: field.score_text,
      task: choice?.action ?? null,
      reason: skip?.reason ?? null,
      frostFrom: field.windows[0]?.from ?? null,
    };
  });
}

// B03: what changes if the farmer accepts a revised plan.
export function planChange(saved, proposal) {
  const sum = (tasks, key) => tasks.reduce((n, t) => n + (t[key] ?? 0), 0);
  const ids = [...new Set([...saved.tasks, ...proposal.tasks].map(t => t.field_id))].sort();
  return {
    rows: ids.map(id => {
      const before = saved.tasks.find(t => t.field_id === id) ?? null;
      const after = proposal.tasks.find(t => t.field_id === id) ?? null;
      const same = before && after && before.action === after.action && before.by === after.by
        && before.stop === after.stop;
      return { id, before, after, same: !!same || (!before && !after) };
    }),
    crew: [sum(saved.tasks, "crew_minutes") / 60, sum(proposal.tasks, "crew_minutes") / 60],
    pump: [sum(saved.tasks, "pump_minutes") / 60, sum(proposal.tasks, "pump_minutes") / 60],
    benefit: [saved.benefit, proposal.benefit],
  };
}

export function skippedExplanationText(entry, lang = "en") {
  if (!entry) return "";
  if (lang === "hi" && entry.text_hi) return entry.text_hi;
  if (entry.text_en) return entry.text_en;
  if (entry.why) return entry.why;
  return entry.reason ?? "";
}

// Phase 2: diff baseline vs preview recommended plans so Sita sees which field gains or loses a slot and why.
export function resourceDiff(baseline, preview, lang = "en") {
  const baseRec = baseline?.strategies?.find(s => s.strategy === "recommended");
  const prevRec = preview?.strategies?.find(s => s.strategy === "recommended");
  const baseTasks = baseRec?.tasks ?? [];
  const prevTasks = prevRec?.tasks ?? [];
  const baseSkip = new Map((baseline?.skipped ?? []).map(s => [s.field_id, s]));
  const prevSkip = new Map((preview?.skipped ?? []).map(s => [s.field_id, s]));
  const ids = [...new Set([
    ...baseTasks.map(t => t.field_id),
    ...prevTasks.map(t => t.field_id),
    ...baseSkip.keys(),
    ...prevSkip.keys(),
  ])].sort();

  const say = (en, hi) => lang === "en" ? en : hi;
  const rows = ids.map(field_id => {
    const before = baseTasks.find(t => t.field_id === field_id)?.action ?? null;
    const after = prevTasks.find(t => t.field_id === field_id)?.action ?? null;
    let change = "same";
    let why = "";
    if (!before && after) {
      change = "gained";
      why = say(
        `Gained ${ACTIONS[after]?.en ?? after} slot under the preview resources.`,
        `झलक संसाधनों में ${ACTIONS[after]?.hi ?? after} का काम जुड़ गया।`
      );
      const prevReason = baseSkip.get(field_id)?.binding_constraint;
      if (prevReason === "crew_only") why += say(" (Extra crew hours unlocked it.)", " (ज़्यादा काम के घंटों से संभव हुआ।)");
      else if (prevReason === "pump_only") why += say(" (Extra pump hours unlocked it.)", " (ज़्यादा पंप घंटों से संभव हुआ।)");
      else if (prevReason === "both_crew_and_pump") why += say(" (Extra crew and pump hours unlocked it.)", " (काम और पंप दोनों के ज़्यादा घंटों से संभव हुआ।)");
    } else if (before && !after) {
      change = "lost";
      why = skippedExplanationText(prevSkip.get(field_id), lang)
        || say(`Lost ${ACTIONS[before]?.en ?? before} slot under the preview resources.`,
          `झलक संसाधनों में ${ACTIONS[before]?.hi ?? before} का काम हट गया।`);
    } else if (before && after && before !== after) {
      change = "switched";
      why = say(
        `Switched from ${ACTIONS[before]?.en ?? before} to ${ACTIONS[after]?.en ?? after} for the highest illustrative benefit within limits.`,
        `सीमा के भीतर बेहतर अनुमानित लाभ के लिए ${ACTIONS[before]?.hi ?? before} से बदलकर ${ACTIONS[after]?.hi ?? after} हुआ।`
      );
    } else if (!before && !after) {
      why = skippedExplanationText(prevSkip.get(field_id) ?? baseSkip.get(field_id), lang);
    } else {
      why = say("Unchanged.", "कोई बदलाव नहीं।");
    }
    return { field_id, before, after, change, why };
  });

  const baseCrew = baseline?.resources?.crew_hours ?? 0;
  const prevCrew = preview?.resources?.crew_hours ?? baseCrew;
  const basePump = baseline?.resources?.pump_hours ?? 0;
  const prevPump = preview?.resources?.pump_hours ?? basePump;
  const baseBenefit = baseRec?.net_benefit_inr ?? 0;
  const prevBenefit = prevRec?.net_benefit_inr ?? 0;
  return {
    changed: rows.some(r => r.change !== "same") || baseCrew !== prevCrew || basePump !== prevPump
      || Boolean(baseline?.pump_down) !== Boolean(preview?.pump_down)
      || baseline?.pump_down?.from !== preview?.pump_down?.from
      || baseline?.pump_down?.to !== preview?.pump_down?.to,
    crewDelta: prevCrew - baseCrew,
    pumpDelta: prevPump - basePump,
    benefitDelta: prevBenefit - baseBenefit,
    rows,
  };
}

// B05: rows for the printable report. Only what the night view at `now` contains.
export function reportSections(night) {
  const tasks = night.tasks ?? [];
  return {
    title: `Pehle farm report · ${night.farm_id} · night of ${night.night}`,
    asOf: night.now,
    forecast: night.forecast?.fetched_at ?? null,
    revisions: (night.plan_history ?? []).map(p => ({
      id: p.plan_id, at: p.at, forecast: p.forecast_fetched_at, conservative: p.conservative,
      tasks: p.tasks, benefit: p.benefit, outage: p.outage ?? null,
    })),
    tasks: tasks.map(t => ({ ...t, done: night.completed?.[t.field_id] ?? null })),
    skipped: night.skipped ?? [],
    observations: night.observations ?? null,
    observedAt: night.observed_at ?? null,
    fields: night.fields ?? [],
  };
}

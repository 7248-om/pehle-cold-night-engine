export const hour = iso => iso.slice(11, 16);
export const money = value => "₹" + value.toLocaleString("en-IN");
export const schedule = run => run ? hour(run.start) + "–" + hour(run.stop) + " IST · " + run.hours + " h" : "No action needed";
export const fraction = (used, limit) => limit ? Math.min(1, used / limit) : 0;

// One plain answer per field, taken from the plan that was actually chosen.
// irrigate | cover: do this · short: not enough people or pump time · late · none · costly
const SKIPPED = { no_window: "none", too_late: "late", no_resources: "short" };
export function fieldAnswer(field, plan) {
  const choice = plan.chosen.find(o => o.field_id === field.field_id);
  const skip = plan.skipped.find(o => o.field_id === field.field_id);
  return {
    kind: choice?.action ?? SKIPPED[skip?.reason] ?? "costly",
    run: choice?.action === "irrigate" ? field.run : null,
    frostFrom: field.windows[0]?.from ?? null,
  };
}

export function planSummary(fields, plan) {
  return { atRisk: fields.filter(f => f.windows.length > 0).length, protectedCount: plan.chosen.length };
}

// Position on a 9 PM to 7 AM bar, in percent. Each frost reading covers the hour that follows it.
export const NIGHT_HOURS = 10;
export function nightSpan(from, to, extraHours = 0) {
  const at = iso => (Number(iso.slice(11, 13)) + Number(iso.slice(14, 16)) / 60 + 3) % 24;
  const start = Math.min(NIGHT_HOURS, at(from)), end = Math.min(NIGHT_HOURS, at(to) + extraHours);
  return { left: start * 100 / NIGHT_HOURS, width: Math.max(0, end - start) * 100 / NIGHT_HOURS };
}

export const usedHours = (plan, kind) => plan.chosen.reduce((sum, o) => sum + o[kind + "_h"], 0);

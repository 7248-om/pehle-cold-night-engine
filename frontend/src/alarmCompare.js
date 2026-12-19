// What one ordinary cold alarm leaves out: each field's own deadline, and how it moves with the forecast.
// Both notice the cold at the same capture in the stored night, so this never compares who was "first".
import { CAPTURES } from "./cutoffLadder.js";

// Every forecast capture already known at this replay time. Never asks for a later one.
export const capturesUpTo = iso => CAPTURES.filter(at => Date.parse(at) <= Date.parse(iso));

// `plans`: field-plan responses, oldest forecast first. A deadline counts only if it was still ahead when
// that forecast arrived, and is listed again only when it moved.
export function fieldDeadlines(plans) {
  const usable = plans.filter(p => p?.status === "ok" && p.fields?.length);
  return (usable.at(-1)?.fields ?? []).map(field => {
    const steps = [];
    for (const plan of usable) {
      const by = plan.fields.find(f => f.field_id === field.field_id)?.cover_by;
      if (!by || Date.parse(by) <= Date.parse(plan.forecast_fetched_at)) continue;
      if (Date.parse(by) !== Date.parse(steps.at(-1)?.by)) steps.push({ by, forecast: plan.forecast_fetched_at });
    }
    const frost = usable.some(p => p.fields.find(f => f.field_id === field.field_id)?.windows.length > 0);
    return { id: field.field_id, crop: field.crop, placeholder: field.t_crit_is_placeholder, frost,
      by: steps.at(-1)?.by ?? null, forecast: steps.at(-1)?.forecast ?? null, was: steps.at(-2) ?? null };
  });
}

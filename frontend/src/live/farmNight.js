// Turns one live farm's tonight check and saved work into the `night` the demo's screens read,
// so both versions show the same alert, three steps and morning check. Pure: no fetching, no clock.
import { CROP_META, formatTime12 } from "../copy.js";
import { cropNames } from "../alertView.js";

const MINUTE = 60000, HOUR = 60 * MINUTE;
const REVIEW_MINUTES = 120; // the demo's rule: decide two hours before the first likely frost hour
const nineOf = night => Date.parse(night + "T21:00:00+05:30");
const ist = ms => new Date(ms + 330 * MINUTE).toISOString().slice(0, 19) + "+05:30";

// One moment can arrive as UTC or as IST, so compare instants, not text.
export const sameForecast = (record, data) => Date.parse(record.forecast) === Date.parse(data.forecast_fetched_at);
export const dayBefore = night => new Date(Date.parse(night + "T00:00:00Z") - 24 * HOUR).toISOString().slice(0, 10);

// Pump times travel to the server as whole hours after 9 PM.
export const toHours = (night, windows) => windows.map(w => ({
  start: Math.round((Date.parse(w.from) - nineOf(night)) / HOUR), end: Math.round((Date.parse(w.to) - nineOf(night)) / HOUR) }));
const fromHours = (night, start, end) => ({ from: ist(nineOf(night) + start * HOUR), to: ist(nineOf(night) + end * HOUR) });

// What step 1 shows before anything is saved: the farm's usual hours, with the pump on when tonight's check needs it.
export function suggested(data, resources) {
  const crew = resources.crew_hours, each = crew % 2 ? 1 : 2;
  const runs = (data.tasks ?? []).filter(t => t.start && t.stop);
  let start = 4, end = 10; // 1 AM to 7 AM, as in the demo
  if (runs.length) {
    const hours = toHours(data.night, runs.map(t => ({ from: t.start, to: t.stop })));
    start = Math.min(...hours.map(h => h.start)); end = Math.max(...hours.map(h => h.end));
  }
  start = Math.min(9, Math.max(0, start)); end = Math.min(10, Math.max(start + 1, end));
  return { people: crew / each, hours_each: each, cloth_fields: null, diesel_l: null,
    pump: resources.pump_hours > 0 ? [fromHours(data.night, start, end)] : [] };
}

function job(task, fields, simulated) {
  const crop = fields.find(f => f.field_id === task.field_id)?.crop ?? null;
  const by = task.by ?? task.start, stop = task.stop ?? null, t = formatTime12;
  const [en, hi] = simulated ? ["This is practice. ", "यह अभ्यास है। "] : ["", ""];
  return { field_id: task.field_id, crop, action: task.action, by, stop, cost_inr: task.cost_inr,
    crew_minutes: (task.crew_h ?? 0) * 60, pump_minutes: (task.pump_h ?? 0) * 60, benefit: task.benefit_inr,
    text_en: en + (stop ? `${task.name}. Run the pump from ${t(by)} to ${t(stop)}.` : `${task.name}. Finish covering the crop by ${t(by)}.`),
    text_hi: hi + (stop ? `${task.name}। ${t(by)} से ${t(stop)} तक पंप चलाएँ।` : `${task.name}। ${t(by)} तक फसल ढकें।`) };
}

export function alertFor(data, now) {
  const at = Date.parse(now), told = data.alert;
  if (told?.status !== "active") return null;
  const risky = data.fields.filter(f => f.at_risk), first = Date.parse(told.first_frost);
  const review = first - REVIEW_MINUTES * MINUTE, limit = review > at ? review : first > at ? first : null;
  const ends = risky.flatMap(f => f.frost_windows.map(w => Date.parse(w.to) + HOUR));
  const passed = ends.length > 0 && Math.max(...ends) <= at;
  const from = formatTime12(told.first_frost), before = limit && formatTime12(new Date(limit).toISOString());
  return {
    sent_at: told.created_at, opened_at: told.opened_at, reminded_at: told.reminded_at ?? null, audio_url: null,
    action_by: limit && new Date(limit).toISOString(), at_frost: limit === first, risk_passed: passed,
    text_en: (data.simulated ? "This is a practice alert. " : "") + `Frost may hurt your ${cropNames(risky, "en")} tonight, from about ${from}. `
      + (before ? `See what to do before ${before}.` : "See what to do now."),
    text_hi: (data.simulated ? "यह एक अभ्यास है। " : "") + `आज रात लगभग ${from} से आपके ${cropNames(risky, "hi")} के खेत में पाला लग सकता है। `
      + (before ? `${before} से पहले देखें कि क्या करना है।` : "अभी देखें कि क्या करना है।"),
    fields_at_risk: risky,
  };
}

// The saved plan's part of the night, shared by tonight and the morning after.
function saved(record, fields) {
  const tasks = list => list.map(t => job(t, fields, record.simulated));
  const conservative = record.strategy === "conservative";
  const limits = record.limits ?? {};
  const history = record.history ?? [{ plan_id: "P1", at: record.saved_at, forecast: record.forecast, strategy: record.strategy,
    benefit_inr: record.benefit_inr, outage: null, tasks: record.tasks }];
  const windows = record.pump ?? (limits.pump_hours > 0 ? [fromHours(record.night, 0, 10)] : []);
  const each = limits.hours_each ?? Math.min(10, Math.max(1, Math.round((limits.crew_hours ?? 0) / (limits.people || 1))));
  return {
    revision: record.revision, plan_id: history.at(-1)?.plan_id, conservative, forecast_fetched_at: record.forecast,
    tasks: tasks(record.tasks), skipped: record.skipped ?? [], benefit: record.benefit_inr, greedy: record.greedy_inr ?? record.benefit_inr,
    completed: Object.fromEntries(record.tasks.filter(t => t.done_at).map(t => [t.field_id, t.done_at])),
    plan_history: history.map(h => ({ plan_id: h.plan_id, at: h.at, forecast_fetched_at: h.forecast,
      conservative: h.strategy === "conservative", tasks: tasks(h.tasks), benefit: h.benefit_inr, outage: h.outage ?? null })),
    outage: record.outage ?? null, observations: record.observations ?? null, observed_at: record.observed_at ?? null,
    resources: limits.crew_hours == null ? null : { people: limits.people ?? 1, hours_each: each, cloth_fields: limits.cloth_fields ?? null,
      diesel_l: limits.diesel_l ?? null, pump: windows, crew_minutes: limits.crew_hours * 60, pump_minutes: limits.pump_hours * 60 },
  };
}

export function tonightNight({ farm, data, record, proposal, queued, now }) {
  const fields = data.fields;
  const farmChanged = !!record && record.farm_revision !== farm.revision;
  const plan = record ? saved(record, fields) : { revision: 0, skipped: [], completed: {}, plan_history: [] };
  return {
    now, night: data.night, farm_id: farm.farm_id, farm_name: farm.name, closed: false, read_only: false, queued, fields,
    forecast: { fetched_at: data.forecast_fetched_at, stale: data.stale,
      age_minutes: Math.max(0, Math.floor((Date.parse(now) - Date.parse(data.forecast_fetched_at)) / MINUTE)) },
    outdated: !!record && (farmChanged || !sameForecast(record, data)), farm_changed: farmChanged,
    suggested: suggested(data, farm.resources), alert: alertFor(data, now), message: data.message ?? null, ...plan,
    proposal: proposal && { tasks: proposal.tasks.map(t => job(t, fields, data.simulated)), skipped: proposal.skipped, benefit: proposal.benefit_inr },
  };
}

// The night that has ended, from its own record: what was forecast, planned, done and seen.
export function morningNight({ farm, record, queued, now }) {
  const fields = record.fields.map(f => ({ crop: farm.fields.find(x => x.field_id === f.field_id)?.crop ?? null, ...f }));
  const told = record.alert, planned = !!record.strategy;
  return {
    ...saved(record, fields), now, night: record.night, farm_id: farm.farm_id, farm_name: farm.name, fields, queued,
    closed: true, read_only: false, outdated: false,
    late: Number(new Date(Date.parse(now) + 330 * MINUTE).toISOString().slice(11, 13)) >= 12,
    ...(planned ? {} : { tasks: null, plan_history: [], resources: null }),
    forecast: { fetched_at: record.forecast, stale: false, age_minutes: 0 },
    alert: told ? { sent_at: told.created_at, opened_at: told.opened_at,
      fields_at_risk: fields.filter(f => told.fields?.includes(f.name)) } : null,
  };
}

// Practice weather only: the same saved plan, seen as if it were 8 AM the next day.
export function practiceMorning({ farm, record, data, queued }) {
  const now = `${new Date(Date.parse(record.night) + 24 * HOUR).toISOString().slice(0, 10)}T08:00:00+05:30`;
  return morningNight({ farm, record: { ...record, alert: record.alert ?? data.alert }, queued, now });
}

// The server's limits for a step the farmer took on the plan they are looking at.
export function limitsFrom(night, values, had) {
  const limits = { people: values.people, hours_each: values.hours_each, pump: toHours(night, values.pump) };
  for (const key of ["cloth_fields", "diesel_l"]) if (values[key] != null) limits[key] = values[key];
  // The saved pump times already leave out a stopped pump. Keep saying why, unless the farmer gave new times.
  if (had?.limits?.outage && JSON.stringify(toHours(night, had.pump ?? [])) === JSON.stringify(limits.pump)) limits.outage = had.limits.outage;
  return limits;
}
export function limitsAfterOutage(night, record, times) {
  const [off] = toHours(night, [times]);
  return { ...record.limits, ...(record.limits.pump ? { pump: toHours(night, record.pump) } : {}), outage: off };
}

export const namesOf = (farm, record) => Object.fromEntries(
  [...farm.fields, ...(record?.tasks ?? []), ...(record?.fields ?? [])].map(f => [f.field_id, f.name]));
export const cropIcon = crop => CROP_META[crop]?.icon;

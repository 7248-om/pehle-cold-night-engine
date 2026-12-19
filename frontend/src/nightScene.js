// Pure helpers for the animated farm night. Every temperature and frost hour comes from the
// planner's field-plan response; nothing here estimates what protecting a field would do.
const HOUR = 3600000;
const ORDER = { low: 0, middle: 1, high: 2 };

// `plans`: field-plan responses, oldest forecast first. A newer forecast replaces the hours it
// covers; earlier hours keep the forecast that was known then.
export function buildNight(plans) {
  const usable = plans.filter(p => p?.status === "ok" && p.fields?.length);
  if (!usable.length) return null;
  const latest = usable.at(-1);
  const hours = [...new Set(usable.flatMap(p => p.fields[0].hourly.map(h => h.hour)))]
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  const fields = latest.fields.map(field => {
    const temps = {}, frost = {};
    for (const plan of usable) {
      const row = plan.fields.find(f => f.field_id === field.field_id);
      for (const h of row?.hourly ?? []) {
        temps[h.hour] = h.field_c;
        frost[h.hour] = row.windows.some(w => Date.parse(w.from) <= Date.parse(h.hour) && Date.parse(h.hour) <= Date.parse(w.to));
      }
    }
    return {
      id: field.field_id, name: field.name ?? null, crop: field.crop, position: field.position, limit: field.t_crit_c,
      placeholder: field.t_crit_is_placeholder, coverBy: field.cover_by ?? null,
      temps: hours.map(h => temps[h]), frost: hours.map(h => frost[h]),
    };
  }).sort((a, b) => ORDER[a.position] - ORDER[b.position]);
  return { hours, fields, forecastAt: latest.forecast_fetched_at };
}

// Live mode's tonight response, in the shape the scene draws. Its forecast always covers the whole night.
export function liveNight(data) {
  if (data?.status !== "ok" || !data.fields.every(f => f.hourly?.length)) return null;
  const night = buildNight([{ status: "ok", forecast_fetched_at: data.forecast_fetched_at, fields: data.fields.map(f => ({
    ...f, windows: f.frost_windows, t_crit_c: f.threshold_c, t_crit_is_placeholder: f.threshold_is_placeholder })) }]);
  return night && { ...night, tasks: data.tasks.map(t => ({ field_id: t.field_id, action: t.action, by: t.by ?? t.start, stop: t.stop ?? null })) };
}

// Where each field sits in the 900-wide drawing: far left, far right, near right, near left corners.
// Up to one field per kind of ground uses the large plots. Otherwise fields share the slope, lowest on the left.
const PLOTS = {
  low: { quad: [[48, 350], [272, 334], [296, 408], [22, 428]], label: [162, 318] },
  middle: { quad: [[332, 308], [556, 270], [594, 358], [314, 400]], label: [445, 264] },
  high: { quad: [[616, 248], [846, 198], [890, 294], [632, 348]], label: [729, 196] },
};
const GROUND = [[0, 352], [272, 334], [556, 270], [900, 190]];
function groundAt(x) {
  const i = GROUND.findIndex(([end]) => x <= end) || 1, [ax, ay] = GROUND[i - 1], [bx, by] = GROUND[i];
  return ay + (by - ay) * (x - ax) / (bx - ax);
}
export function plotLayout(fields) {
  if (new Set(fields.map(f => f.position)).size === fields.length) {
    return fields.map(f => ({ ...PLOTS[f.position], columns: 9 }));
  }
  const slot = 864 / fields.length;
  return fields.map((_, i) => {
    const left = 18 + i * slot + slot * .07, right = left + slot * .84, lean = slot * .05;
    const [a, b] = [groundAt(left), groundAt(right)];
    return { quad: [[left + lean, a], [right, b], [right + lean, b + 82], [left, a + 82]],
      label: [(left + right) / 2, (a + b) / 2 - 14], columns: Math.max(2, Math.round(slot / 31)) };
  });
}

// The stored night starts at 9 PM. A midnight forecast does not, so the scene also needs the one before it.
export function earlierForecast(plan) {
  if (plan?.status !== "ok" || !plan.fields?.length) return null;
  return plan.fields[0].hourly[0].hour.slice(11, 13) === "21" ? null
    : new Date(Date.parse(plan.forecast_fetched_at) - 60000).toISOString();
}

export const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

// `at` is a position in hours from the first forecast hour. Between hours: straight line, as in the planner.
export function tempAt(field, at) {
  const i = clamp(Math.floor(at), 0, field.temps.length - 1), next = Math.min(i + 1, field.temps.length - 1);
  return field.temps[i] + (field.temps[next] - field.temps[i]) * (at - i);
}

export const isFrosty = (field, at) => !!field.frost[clamp(Math.floor(at), 0, field.frost.length - 1)];
export const timeAt = (night, at) => Date.parse(night.hours[0]) + at * HOUR;
export const positionOf = (night, iso) => clamp((Date.parse(iso) - Date.parse(night.hours[0])) / HOUR, 0, night.hours.length - 1);
export const degrees = value => (Math.round(value * 10) / 10 || 0).toFixed(1).replace("-", "−") + "°C";

// What to draw on a field: "pump" while it is booked to run, "cover" from its deadline or when recorded done.
// A deadline that has really passed (`now`) with nothing recorded is "cover-missed", never shown as covered.
export function workAt(task, ms, doneAt, now = 0) {
  if (!task) return null;
  if (task.action === "irrigate") {
    return ms < Date.parse(task.by) ? "pump-waiting" : ms < Date.parse(task.stop) ? "pump" : null;
  }
  if (doneAt) return ms >= Date.parse(doneAt) ? "cover" : "cover-waiting";
  if (ms < Date.parse(task.by)) return "cover-waiting";
  return now > Date.parse(task.by) ? "cover-missed" : "cover";
}

// Why a saved covering job no longer fits after a newer forecast. Null unless the hours prove it.
export function shortfall(saved, proposal, night, resources) {
  for (const task of saved ?? []) {
    if (task.action !== "cover" || proposal?.some(p => p.field_id === task.field_id && p.action === "cover")) continue;
    const field = night.fields.find(f => f.id === task.field_id);
    if (!field?.coverBy || !resources) continue;
    const window = Math.max(0, Date.parse(field.coverBy) - Date.parse(night.now)) / HOUR;
    const left = Math.min(resources.crew_minutes / 60, resources.people * window);
    const need = task.crew_minutes / 60;
    if (need > left) return { id: field.id, crop: field.crop, need, left, by: field.coverBy };
  }
  return null;
}

// The one thing worth saying at this hour, most important first. The screen turns it into words.
export function momentAt(night, tasks, at) {
  const i = Math.floor(at), ms = timeAt(night, i);
  const first = night.fields.filter(f => f.frost[i] && !f.frost[i - 1]);
  if (first.length) return { kind: "frost", ids: first.map(f => f.id) };
  const starting = tasks.find(t => Math.floor(positionOf(night, t.by)) === i && Date.parse(t.by) >= Date.parse(night.hours[0]));
  if (starting) return { kind: starting.action === "irrigate" ? "pump" : "cover", ids: [starting.field_id] };
  if (i === night.hours.length - 1) return { kind: "end" };
  const cold = night.fields.filter(f => f.frost[i]), safe = night.fields.filter(f => !f.frost.some(Boolean));
  if (cold.length && safe.length) return { kind: "safe", ids: safe.map(f => f.id) };
  if (cold.length) return { kind: "cold", ids: cold.map(f => f.id) };
  if (i === 0) return { kind: "start" };
  // Only say cold air is collecting when the forecast shows it: cooling, and colder on the lowest ground.
  const low = night.fields.filter(f => f.position === night.fields[0].position), rest = night.fields.filter(f => !low.includes(f));
  const settling = rest.length && low.every(f => f.temps[i] < f.temps[i - 1] && rest.every(r => f.temps[i] < r.temps[i]));
  return settling ? { kind: "sinking", ids: low.map(f => f.id) } : { kind: "clear" };
}

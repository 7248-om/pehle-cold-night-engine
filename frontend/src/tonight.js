// Plain-language helpers for Tonight's work. They only describe the saved night; they decide nothing.
const HOURS = ["21", "22", "23", "00", "01", "02", "03", "04", "05", "06", "07"];

export function instant(night, clock) {
  const date = new Date(night + "T00:00:00Z");
  if (Number(clock.slice(0, 2)) < 12) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10) + "T" + clock + ":00+05:30";
}

// Whole hours of the night, plus a saved time that is not on the hour.
export function clockChoices(night, saved) {
  const all = HOURS.map(h => h + ":00");
  if (saved && !all.includes(saved)) all.push(saved);
  return all.sort((a, b) => Date.parse(instant(night, a)) - Date.parse(instant(night, b)));
}

export function duration(minutes, lang = "en") {
  const h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
  const parts = lang === "en" ? [h && `${h} h`, m && `${m} min`] : [h && `${h} ${h === 1 ? "घंटा" : "घंटे"}`, m && `${m} मिनट`];
  return parts.filter(Boolean).join(" ") || (lang === "en" ? "0 min" : "0 मिनट");
}

// `by` is the finish time for covering and the start time for the pump; only the pump has `stop`.
export function jobState(task, completed, now) {
  if (completed) return { state: "done" };
  const at = Date.parse(now), by = Date.parse(task.by), left = (by - at) / 60000;
  if (task.stop && at >= by) return at < Date.parse(task.stop) ? { state: "running" } : { state: "ended" };
  return left < 0 ? { state: "late" } : { state: "todo", left };
}

// A newer plan leaves out a job whose start time has passed, because it can no longer be started.
// That is not advice to stop work under way, so it is never shown as a recommendation.
export function changeAdvice(rows, now) {
  const started = r => r.before && Date.parse(now) >= Date.parse(r.before.by);
  const changed = rows.filter(r => !r.same);
  return { rows: changed.filter(r => !started(r)), dropsStarted: changed.some(started) };
}

export function skipReason(entry, lang = "en") {
  const say = (en, hi) => lang === "en" ? en : hi;
  if (entry.reason === "no_window") return say("No frost expected here. Nothing to do.", "यहाँ पाले का अनुमान नहीं है। कुछ नहीं करना है।");
  if (entry.reason === "too_late") return say("It is too late to start work here.", "यहाँ काम शुरू करने का समय निकल गया है।");
  if (entry.reason !== "no_resources") return say("Work here would cost more than it may help.", "यहाँ काम का खर्च अनुमानित फ़ायदे से ज़्यादा है।");
  if (entry.binding_constraint === "pump_window") return say("The pump is off when this field needs it.", "जब इस खेत को पंप चाहिए, तब पंप बंद है।");
  const crew = entry.smallest_change?.extra_crew_h ?? 0, pump = entry.smallest_change?.extra_pump_h ?? 0;
  if (!crew && !pump) return say("Not enough helpers or pump time for this field.", "इस खेत के लिए लोग या पंप का समय कम है।");
  const need = [crew && say(`${crew} more ${crew === 1 ? "hour" : "hours"} of work`, `${crew} ${crew === 1 ? "घंटा" : "घंटे"} और काम`),
    pump && say(`${pump} more pump ${pump === 1 ? "hour" : "hours"}`, `${pump} ${pump === 1 ? "घंटा" : "घंटे"} और पंप`)].filter(Boolean).join(say(" and ", " और "));
  return say(`Not in the plan. It needs ${need}.`, `योजना में नहीं है। इसके लिए ${need} चाहिए।`);
}

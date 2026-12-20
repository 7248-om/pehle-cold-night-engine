// Deterministic farmer-specific suggestions from dated same-farm observations (Phase 2).
// Never modifies crop thresholds. With no history, surfaces the baseline plan unchanged.
import { CROP_META } from "./copy.js";
import { FARM_OBS_KEY } from "./offlineQueue.js";

const VALID = new Set(["changes", "unsure", "clear", "unseen"]);

export const SAMPLE_OBSERVATION = {
  farm_id: "farm-F07",
  night: "2026-01-10",
  observed_at: "2026-01-11T08:00:00+05:30",
  simulated: true,
  observations: { A: "changes", B: "clear", C: "unseen" },
};

function isDateString(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function loadFarmObservations(storage, farmId) {
  if (!storage?.getItem) return [];
  try {
    const parsed = JSON.parse(storage.getItem(FARM_OBS_KEY));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(r => r && r.farm_id === farmId && isDateString(r.night) && r.observations);
  } catch {
    return [];
  }
}

export function saveFarmObservation(storage, record) {
  if (!storage?.setItem || !record?.farm_id || !isDateString(record.night) || !record.observations) return false;
  try {
    const existing = JSON.parse(storage.getItem(FARM_OBS_KEY) || "[]");
    const list = Array.isArray(existing) ? existing : [];
    const filtered = list.filter(r => !(r.farm_id === record.farm_id && r.night === record.night));
    storage.setItem(FARM_OBS_KEY, JSON.stringify([...filtered, record]));
    return true;
  } catch {
    return false;
  }
}

export function buildFarmSuggestions(farmId, fields, history, currentNight = null, names) {
  const fieldMeta = new Map((fields ?? []).map(f => [f.field_id, f]));
  const relevant = (history ?? [])
    .filter(r => r && r.farm_id === farmId && isDateString(r.night) && r.observations && typeof r.observations === "object")
    .filter(r => !currentNight || !isDateString(currentNight) || r.night < currentNight)
    .sort((a, b) => {
      if (a.night !== b.night) return b.night.localeCompare(a.night);
      return String(b.observed_at ?? "").localeCompare(String(a.observed_at ?? ""));
    });

  const latest = new Map();
  for (const record of relevant) {
    for (const [fid, status] of Object.entries(record.observations)) {
      if (!fieldMeta.has(fid) || latest.has(fid)) continue;
      if (!VALID.has(status) || status === "unseen") continue;
      latest.set(fid, { record, status });
    }
  }

  const suggestions = [...latest.keys()].sort().map(fid => {
    const { record, status } = latest.get(fid);
    const meta = fieldMeta.get(fid);
    const crop = meta?.crop ?? "";
    const position = meta?.position ?? "";
    const en = names?.[fid] ?? `field ${fid}`, hi = names?.[fid] ?? `खेत ${fid}`;
    const cropEn = crop, cropHi = names ? CROP_META[crop]?.hi ?? crop : crop;
    let text_en;
    let text_hi;
    if (status === "changes") {
      text_en = `On ${record.night}, visible changes were noted on ${en} (${cropEn}${position ? `, ${position}` : ""}). Inspect this field closely under tonight's forecast and confirm action with local extension guidance. Crop thresholds remain unchanged.`;
      text_hi = `${record.night} को ${hi} (${cropHi}) में बदलाव दिखे थे। आज रात के पूर्वानुमान के साथ इस खेत को ध्यान से जाँचें और स्थानीय कृषि सलाह से पुष्टि करें। फसल की तापमान सीमा नहीं बदली गई है।`;
    } else if (status === "unsure") {
      text_en = `On ${record.night}, morning check for ${en} (${cropEn}${position ? `, ${position}` : ""}) was marked unsure. Plan an early inspection if cold hours return. Crop thresholds remain unchanged.`;
      text_hi = `${record.night} की सुबह ${hi} (${cropHi}) की जाँच में पक्का नहीं था। ठंड होने पर इस खेत को पहले देख लें। फसल की तापमान सीमा नहीं बदली गई है।`;
    } else {
      text_en = `On ${record.night}, no visible changes were noted on ${en} (${cropEn}${position ? `, ${position}` : ""}). Keep following tonight's forecast and baseline crop thresholds.`;
      text_hi = `${record.night} को ${hi} (${cropHi}) में कोई बदलाव नहीं दिखा। आज रात का पूर्वानुमान और मूल फसल सीमा लागू रहती है।`;
    }
    return {
      field_id: fid,
      crop,
      night: record.night,
      observed_at: record.observed_at ?? null,
      observation: status,
      simulated: Boolean(record.simulated),
      text_en,
      text_hi,
    };
  });

  const hasHistory = suggestions.length > 0;
  return {
    farm_id: farmId,
    has_history: hasHistory,
    thresholds_unchanged: true,
    suggestions,
    baseline_note_en: hasHistory
      ? "Showing baseline plan with unchanged crop thresholds."
      : "No prior observations recorded for this farm. Showing the baseline plan with unchanged crop thresholds.",
    baseline_note_hi: hasHistory
      ? "मूल फसल सीमाओं के साथ योजना दिखाई जा रही है।"
      : "इस खेत के लिए पिछले कोई अवलोकन दर्ज नहीं हैं। बिना सीमा बदले मूल योजना दिखाई जा रही है।",
  };
}

// Pure helpers for the alert screen. The server decides the state; this only picks what to show.
import { CROP_META, formatTime12 } from "./copy.js";

// waiting: nothing loaded · quiet: checked, no field at risk · new: sent, unopened · open: opened
export function alertPhase(night) {
  if (!night) return "waiting";
  if (!night.alert) return "quiet";
  return night.alert.opened_at ? "open" : "new";
}

export function cropNames(fields, lang) {
  const names = [...new Set((fields ?? []).map(f => f.crop))]
    .map(c => (lang === "en" ? CROP_META[c]?.en.toLowerCase() : CROP_META[c]?.hi) ?? c);
  const last = names.pop();
  return names.length ? `${names.join(", ")} ${lang === "en" ? "and" : "और"} ${last}` : last ?? "";
}

export function ageText(minutes, lang) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  const parts = lang === "en" ? [h && `${h} h`, (m || !h) && `${m} min`] : [h && `${h} घंटे`, (m || !h) && `${m} मिनट`];
  return parts.filter(Boolean).join(" ");
}

const DAY = { hi: "hi-IN", en: "en-IN" };
export function captureText(iso, lang) {
  const day = new Intl.DateTimeFormat(DAY[lang === "en" ? "en" : "hi"], {
    timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
  }).format(new Date(iso));
  return `${day}, ${formatTime12(iso)}`;
}

const FAILED_KEYS = { not_allowed: "waNotAllowed", join: "waJoin", window: "waWindow", keys: "waKeys", setup: "waKeys", limit: "waLimit" };

// What to say about the phone message, or null when this demo does not send one.
export function messageNote(message) {
  if (!message) return null;
  if (message.channel === "messages") return message.status === "failed" ? { tone: "warn", key: "macFailed" }
    : { tone: "info", key: message.status === "accepted" ? "macSent" : "macSending" };
  if (message.status === "failed") return { tone: "warn", key: FAILED_KEYS[message.reason] ?? "waFailed" };
  return { tone: "info", key: { accepted: "waAccepted", delivered: "waDelivered" }[message.status] ?? "waSending" };
}

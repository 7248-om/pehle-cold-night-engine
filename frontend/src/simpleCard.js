// Helpers for the picture-first farmer card. Times are read in IST.
const parts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function istClock(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const [hour, minute] = parts.format(new Date(ms)).split(":").map(Number);
  return { hour, minute };
}

// Angles in degrees, clockwise from 12, for drawing a clock face.
export function clockHands(iso) {
  const t = istClock(iso);
  if (!t) return null;
  return { hour: (t.hour % 12) * 30 + t.minute * 0.5, minute: t.minute * 6 };
}

// "रात 1 बजे", "सुबह 3 बजे", "रात 11:30 बजे": the words a farmer hears, matching the spoken message.
export function deadlineWords(iso) {
  const t = istClock(iso);
  if (!t) return null;
  const period = t.hour >= 3 && t.hour < 12 ? "सुबह" : t.hour >= 12 && t.hour < 17 ? "दोपहर" : t.hour >= 17 && t.hour < 20 ? "शाम" : "रात";
  const h12 = t.hour % 12 || 12;
  const clock = t.minute ? `${h12}:${String(t.minute).padStart(2, "0")}` : String(h12);
  return `${period} ${clock} बजे`;
}

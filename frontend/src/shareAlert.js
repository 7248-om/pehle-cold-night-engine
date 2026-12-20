// Pure helpers for user-reviewed alert drafts (never auto-sent, never marked delivered).

export function buildShareDraft({ lang = "en", simulated = true, practice = false, text = "" } = {}) {
  const hi = lang === "hi";
  const subject = simulated
    ? (hi ? "पहले · अभ्यास · असली चेतावनी नहीं" : practice ? "Pehle · Practice · Not a real warning" : "Pehle · Demo · Simulated frost alert")
    : (hi ? "पहले · पाले का खतरा" : "Pehle · Frost risk");
  const normalized = String(text ?? "").replace(/\r?\n/g, "\r\n");
  const plainText = `${subject}\r\n\r\n${normalized}`;
  const encodedBody = encodeURIComponent(plainText);
  return {
    subject,
    plainText,
    whatsappUrl: `https://wa.me/?text=${encodedBody}`,
    mailtoUrl: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodedBody}`,
    delivered: false,
    simulated: Boolean(simulated),
  };
}

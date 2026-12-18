// Shared display formatting. All times are shown in IST.
export function formatIst(iso) {
  if (!iso) return "—";
  const dt = new Date(String(iso).replace(/(\.\d{3})\d+/, "$1"));
  const date = dt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
  const time = dt.toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  return `${date} · ${time} IST`;
}

const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
export const clockIst = iso => (iso ? clockFmt.format(new Date(String(iso).replace(/(\.\d{3})\d+/, "$1"))) : "—");
export const percent = value => (value * 100).toFixed(1) + "%";
export const VOLUNTEERS = { V1: "Isha", V2: "Kabir", C1: "Coordinator" };

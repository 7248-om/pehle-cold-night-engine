// Live-mode client for /v2. The bearer token lives in sessionStorage, so closing the tab signs out.
const BASE_URL = (import.meta.env?.VITE_API_BASE_URL || "").replace(/\/$/, "");
const KEY = "pehle.live.token";

export class LiveError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Request failed (${status})`);
    this.status = status;
    this.code = body?.error?.code || "ERROR";
  }
}

export const token = {
  get() { try { return sessionStorage.getItem(KEY); } catch { return null; } },
  set(value) { try { sessionStorage.setItem(KEY, value); } catch { /* private mode: this tab only */ } },
  clear() { try { sessionStorage.removeItem(KEY); } catch { /* ignore */ } },
};

export async function live(path, { method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  const bearer = token.get();
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  let response;
  try {
    response = await fetch(`${BASE_URL}/v2${path}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new LiveError(0, { error: { code: "OFFLINE", message: "Cannot reach the server. Check the connection and try again." } });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new LiveError(response.status, data);
  return data;
}

export const ACTIONS = { cover: ["Cover the crop", "फसल ढकें"], irrigate: ["Run the pump", "पंप चलाएँ"] };
export const POSITIONS = { low: ["Low ground", "नीची ज़मीन"], middle: ["Middle", "बीच"], high: ["High ground", "ऊँची ज़मीन"] };

// Dates follow the app's language. LiveApp sets this before it draws.
let locale = "en-IN";
export const setDateLanguage = lang => { locale = lang === "hi" ? "hi-IN" : "en-IN"; };

export function time12(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export function when(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(locale, { day: "numeric", month: "short", hour: "numeric",
    minute: "2-digit", timeZone: "Asia/Kolkata" });
}

// With the year, for paper.
export function dated(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric",
    minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export const rupees = n => `₹${Number(n || 0).toLocaleString("en-IN")}`;

// A blank field row for the farm editor. Costs are left to the server's per-acre placeholder defaults.
export function blankField(index) {
  return { name: `${locale === "hi-IN" ? "खेत" : "Field"} ${String.fromCharCode(65 + index)}`, crop: "potato", stage: "green_foliage",
    position: "middle", area_acres: 1, value_inr: 50000 };
}

// Only the editable keys go back to the server.
export function fieldPayload(rows) {
  return rows.map(({ field_id, name, crop, stage, position, area_acres, value_inr }) => ({
    ...(field_id ? { field_id } : {}), name, crop, stage, position,
    area_acres: Number(area_acres), value_inr: Math.round(Number(value_inr)) }));
}

// "My field" (tonight's drawing, plan and work) joins the farmer's tabs only when there is something to do.
export function navFor(role, plan = false) {
  const mine = ["data", "My data", "मेरा डेटा"];
  if (role === "farmer") return [["tonight", "Tonight", "आज रात"], ...(plan ? [["plan", "My field", "खेत"]] : []), ["messages", "Messages", "संदेश"], ["farm", "My farm", "मेरा खेत"], mine];
  const staff = [["board", "Tonight board", "आज रात"], ["farms", "Farms", "खेत"], ["people", "People", "लोग"],
    ["places", "Villages & zones", "गाँव और क्षेत्र"], ["crops", "Crop rules", "फसल नियम"]];
  return role === "admin" ? [...staff, ["settings", "Settings", "सेटिंग"], ["audit", "Audit log", "रिकॉर्ड"], mine] : [...staff, mine];
}

// Raw JPEG upload (the server checks it again and removes location data).
export async function liveUpload(path, blob) {
  const headers = { "Content-Type": "image/jpeg", Accept: "application/json" };
  const bearer = token.get();
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  let response;
  try {
    response = await fetch(`${BASE_URL}/v2${path}`, { method: "POST", headers, body: blob });
  } catch {
    throw new LiveError(0, { error: { code: "OFFLINE", message: "Cannot reach the server. Check the connection and try again." } });
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new LiveError(response.status, data);
  return data;
}

// Photos need the bearer token, so they load through fetch and show as a local object URL.
export async function liveImageUrl(path) {
  const response = await fetch(`${BASE_URL}/v2${path}`, { headers: { Authorization: `Bearer ${token.get()}` } });
  if (!response.ok) throw new LiveError(response.status, await response.json().catch(() => ({})));
  return URL.createObjectURL(await response.blob());
}

// The longest side after shrinking, and the JPEG quality. Keeps uploads small on slow networks.
export const PHOTO_MAX_SIDE = 1600;

export function fitWithin(width, height, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

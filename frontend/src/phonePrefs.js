// Session persistence helpers for farmer phone display preferences (Simple and Large-text modes).
export const PHONE_PREFS = {
  simple: "pehle.simple",
  largeText: "pehle.largeText",
};

export function readPhoneFlag(key, storage = globalThis.sessionStorage) {
  try {
    return storage?.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writePhoneFlag(key, on, storage = globalThis.sessionStorage) {
  if (!storage?.setItem) return false;
  try {
    storage.setItem(key, on ? "1" : "0");
    return true;
  } catch {
    return false;
  }
}

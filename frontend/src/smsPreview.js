// Calculate Unicode (UCS-2) vs GSM-7 SMS segment counts for previewing real channel limits.
export function smsSegments(text) {
  const value = String(text ?? "");
  if (!value.length) return { chars: 0, segments: 0, encoding: "UCS-2 (Unicode)" };
  const chars = value.length;
  const unicode = /[^\x00-\x7F]/.test(value);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const segments = chars <= single ? 1 : Math.ceil(chars / multi);
  return {
    chars,
    segments,
    encoding: unicode ? "UCS-2 (Unicode)" : "GSM-7",
  };
}

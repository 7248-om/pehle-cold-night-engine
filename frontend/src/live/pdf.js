// Makes an A4 PDF in the browser with no library. Each page is drawn on a canvas, so the browser shapes Hindi
// correctly with the device's own fonts, and stored in the file as a picture. English text is also added invisibly,
// so it can be searched and copied; Hindi text can only be read or printed.
const W = 1240, H = 1754, M = 84;  // A4 at 150 dots per inch
const PT = 72 / 150;
const FONT = '-apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Devanagari", "Nirmala UI", Arial, sans-serif';
const INK = "#0f172a", MUTED = "#475569", LINE = "#cbd5e1", BRAND = "#0f766e", NIGHT = "#071521";

const ascii = text => new TextEncoder().encode(text);
const literal = text => text.replace(/[^\x20-\x7e]+/g, " ").replace(/[\\()]/g, "\\$&");
const hex16 = text => [...text].map(c => { const s = String.fromCodePoint(c.codePointAt(0));
  return [...Array(s.length).keys()].map(i => s.charCodeAt(i).toString(16).padStart(4, "0")).join(""); }).join("");

// pages: [{ jpeg: Uint8Array, width, height, text: [{ value, x, y, size }] }] in canvas pixels, y at the baseline.
export function pdfBytes(pages, { title = "Pehle", lang = "en" } = {}) {
  const parts = [], offsets = [];
  let length = 0;
  const add = bytes => { const b = typeof bytes === "string" ? ascii(bytes) : bytes; parts.push(b); length += b.length; };
  const object = (n, ...body) => { offsets[n] = length; add(`${n} 0 obj\n`); body.forEach(add); add("\nendobj\n"); };
  const first = 5, count = first + pages.length * 3;
  add("%PDF-1.4\n"); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
  object(1, `<< /Type /Catalog /Pages 2 0 R /Lang (${lang}) /ViewerPreferences << /DisplayDocTitle true >> >>`);
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first + i * 3} 0 R`).join(" ")}] >>`);
  object(3, `<< /Title <FEFF${hex16(title)}> /Producer (Pehle) >>`);
  object(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((page, i) => {
    const n = first + i * 3, w = (page.width * PT).toFixed(2), h = (page.height * PT).toFixed(2);
    object(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${n + 1} 0 R /Resources << /XObject << /Im ${n + 2} 0 R >> /Font << /F 4 0 R >> >> >>`);
    const hidden = (page.text || []).filter(t => literal(t.value).trim()).map(t =>
      `BT 3 Tr /F ${(t.size * PT).toFixed(2)} Tf ${(t.x * PT).toFixed(2)} ${((page.height - t.y) * PT).toFixed(2)} Td (${literal(t.value)}) Tj ET`);
    const content = ascii(`q ${w} 0 0 ${h} 0 0 cm /Im Do Q\n${hidden.join("\n")}\n`);
    object(n + 1, `<< /Length ${content.length} >>\nstream\n`, content, "\nendstream");
    object(n + 2, `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg, "\nendstream");
  });
  const start = length;
  add(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) add(`${String(offsets[n]).padStart(10, "0")} 00000 n \n`);
  add(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

// Lines that fit `width`. Splits inside a word only when the word alone is too long, never inside a Hindi letter.
export function wrap(text, width, measure) {
  const lines = [];
  for (const paragraph of String(text ?? "").split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= width) { line = next; continue; }
      if (line) lines.push(line);
      line = word;
      if (measure(word) > width) {
        line = "";
        const letters = globalThis.Intl?.Segmenter ? [...new Intl.Segmenter().segment(word)].map(s => s.segment) : [...word];
        for (const letter of letters) {
          if (line && measure(line + letter) > width) { lines.push(line); line = ""; }
          line += letter;
        }
      }
    }
    lines.push(line);
  }
  return lines;
}

// report: { title, subtitle, note, sections: [{ title, note, pairs: [[label, value]], table: { head, rows, widths }, empty }], footer }
export async function reportPdf(report, lang) {
  const pages = [];
  let ctx, y;
  const font = (size, weight = 400) => { ctx.font = `${weight} ${size}px ${FONT}`; };
  const put = (value, x, at, size, weight = 400, color = INK) => {
    font(size, weight); ctx.fillStyle = color; ctx.fillText(value, x, at);
    pages.at(-1).text.push({ value, x, y: at, size });
  };
  const newPage = () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: W, height: H });
    ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    pages.push({ canvas, text: [] });
    y = M;
  };
  const room = height => { if (y + height > H - M - 40) { newPage(); return true; } return false; };
  const paragraph = (text, size, { weight, color, width = W - 2 * M, x = M, gap = 10 } = {}) => {
    font(size, weight);
    for (const line of wrap(text, width, t => ctx.measureText(t).width)) {
      room(size * 1.45);
      put(line, x, y + size, size, weight, color);
      y += size * 1.45;
    }
    y += gap;
  };

  newPage();
  ctx.fillStyle = NIGHT; ctx.fillRect(0, 0, W, 108);
  put("Pehle · पहले", M, 68, 34, 700, "#fff");
  y = 150;
  paragraph(report.title, 42, { weight: 700, color: BRAND, gap: 4 });
  if (report.subtitle) paragraph(report.subtitle, 22, { color: MUTED });
  if (report.note) paragraph(report.note, 23, { weight: 700, color: "#92400e" });

  for (const section of report.sections) {
    y += 22;
    room(section.table?.rows.length ? 360 : 170);  // keep a heading with the start of its content
    paragraph(section.title, 29, { weight: 700, gap: 2 });
    ctx.fillStyle = BRAND; ctx.fillRect(M, y, 64, 4); y += 18;
    if (section.note) paragraph(section.note, 20, { color: MUTED });
    for (const [label, value] of section.pairs || []) {
      font(22, 600);
      const lines = wrap(value || "—", W - 2 * M - 330, t => ctx.measureText(t).width);
      room(lines.length * 32);
      put(label, M, y + 22, 22, 400, MUTED);
      lines.forEach((line, i) => put(line, M + 330, y + 22 + i * 32, 22, 600));
      y += lines.length * 32 + 6;
    }
    if (section.table?.rows.length) {
      const { head, rows } = section.table, total = W - 2 * M, pad = 12, size = 20, step = 28;
      const shares = section.table.widths || head.map(() => 1), sum = shares.reduce((a, b) => a + b, 0);
      const widths = shares.map(s => s / sum * total), xs = widths.map((_, i) => M + widths.slice(0, i).reduce((a, b) => a + b, 0));
      const row = (cells, heading) => {
        const weight = heading ? 700 : 400;
        font(size, weight);
        const lines = cells.map((cell, i) => wrap(cell || "—", widths[i] - 2 * pad, t => ctx.measureText(t).width));
        const height = Math.max(...lines.map(l => l.length)) * step + 18;
        if (!heading && room(height)) row(head, true);
        if (heading) { ctx.fillStyle = "#e6f4f1"; ctx.fillRect(M, y, total, height); }
        lines.forEach((cell, i) => cell.forEach((line, n) => put(line, xs[i] + pad, y + 30 + n * step, size, !heading && i === 0 ? 600 : weight)));
        y += height;
        ctx.fillStyle = LINE; ctx.fillRect(M, y - 1, total, 1);
      };
      room(110);
      row(head, true);
      rows.forEach(cells => row(cells));
      y += 8;
    } else if (section.empty) paragraph(section.empty, 22, { color: MUTED });
  }

  for (const [i, page] of pages.entries()) {
    ctx = page.canvas.getContext("2d");
    const text = `${i + 1} / ${pages.length}`;
    font(17); ctx.fillStyle = MUTED;
    ctx.fillText(report.footer, M, H - 48); ctx.fillText(text, W - M - ctx.measureText(text).width, H - 48);
    page.text.push({ value: report.footer, x: M, y: H - 48, size: 17 });
    const blob = await new Promise(resolve => page.canvas.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) throw new Error("Could not make the PDF.");
    Object.assign(page, { jpeg: new Uint8Array(await blob.arrayBuffer()), width: W, height: H });
    page.canvas.width = 0;  // free the memory before the next page
  }
  return pdfBytes(pages, { title: report.title, lang });
}

export function save(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

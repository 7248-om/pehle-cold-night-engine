import test from "node:test";
import assert from "node:assert/strict";
import { pdfBytes, wrap } from "../src/live/pdf.js";
import { fileName, myReport, tonightReport } from "../src/live/reports.js";

const letters = text => text.length;

test("text wraps by word, and splits a word only when it cannot fit", () => {
  assert.deepEqual(wrap("cover the crop tonight", 9, letters), ["cover the", "crop", "tonight"]);
  assert.deepEqual(wrap("abcdefghij", 4, letters), ["abcd", "efgh", "ij"]);
  assert.deepEqual(wrap("one\ntwo", 20, letters), ["one", "two"]);
  assert.equal(wrap("क्षेत्र क्षेत्र", 3, letters).join("").replaceAll(" ", ""), "क्षेत्रक्षेत्र");  // nothing lost
});

test("the file is a well-formed PDF whose index points at every object", () => {
  const page = { jpeg: new Uint8Array([255, 216, 255, 217]), width: 1240, height: 1754, text: [{ value: "Farm (low) \\ ₹50", x: 10, y: 20, size: 20 }, { value: "पाला", x: 1, y: 1, size: 9 }] };
  const text = Buffer.from(pdfBytes([page, page], { title: "रिपोर्ट", lang: "hi" })).toString("latin1");
  assert.ok(text.startsWith("%PDF-1.4") && text.trimEnd().endsWith("%%EOF"));
  assert.match(text, /\/Count 2 /);
  assert.match(text, /\(Farm \\\(low\\\) \\\\ +50\) Tj/);
  const start = Number(text.match(/startxref\n(\d+)/)[1]);
  assert.equal(text.slice(start, start + 4), "xref");
  const rows = text.slice(start).match(/\d{10} 00000 n/g);
  assert.equal(rows.length, 10);
  rows.forEach((row, i) => assert.equal(text.slice(Number(row.slice(0, 10))).startsWith(`${i + 1} 0 obj`), true, `object ${i + 1}`));
});

const exported = { generated_at: "2026-12-20T16:00:00Z", profile: { user_id: "u-12345678", name: "Ramesh", email: "r@example.org", role: "farmer", village_ids: ["v-1"], language: "en", created_at: "2026-12-19T16:00:00Z", consent: { at: "2026-12-19T16:00:00Z" }, revision: 4 },
  farms: [{ farm_id: "farm-12345678", name: "Home farm", village_id: "v-1", resources: { crew_hours: 6, pump_hours: 3 }, fields: [{ field_id: "A", name: "Low", crop: "potato", stage: "green_foliage", position: "low", area_acres: 1, value_inr: 50000 }] }],
  nights: [{ farm_id: "farm-12345678", night: "2026-12-19", alert: { fields: ["Low"], first_frost: "2026-12-20T02:00:00+05:30", opened_at: null, simulated: true } }, { farm_id: "farm-12345678", night: "2026-12-18", alert: null }],
  work: [{ farm_id: "farm-12345678", night: "2026-12-19", strategy: "recommended", simulated: true, tasks: [{ name: "Low", action: "cover", done_at: "2026-12-19T17:00:00Z" }], fields: [{ field_id: "A", name: "Low" }], observed_at: "2026-12-20T02:00:00Z", observations: { A: "clear" } }],
  photos: [{ farm_id: "farm-12345678", field_id: "A", photo_id: "p-12345678", caption: "leaves", uploaded_at: "2026-12-20T03:00:00Z" }], messages: [], activity: [{ actor: "u-12345678", action: "work.save", at: "2026-12-19T17:00:00Z" }] };

test("a farmer's report says what matters in their language, with no ids", () => {
  for (const lang of ["en", "hi"]) {
    const text = JSON.stringify(myReport(exported, { "v-1": "Khandauli" }, lang));
    for (const wanted of ["Ramesh", "Home farm", "Khandauli", "₹50,000", "2026-12-19", "leaves", "2026"]) assert.ok(text.includes(wanted), `${lang}: ${wanted}`);
    assert.doesNotMatch(text, /u-12345678|farm-12345678|p-12345678|v-1|green_foliage|work\.save|undefined|null|NaN/);
    assert.match(text, lang === "en" ? /Not read.*Cover the crop: Low \(done.*Low: Looks fine/ : /नहीं पढ़ी.*फसल ढकें: Low.*Low: ठीक है/);
    assert.match(text, lang === "en" ? /\(practice\)/ : /\(अभ्यास\)/);
  }
});

test("staff get farms, unread alerts and places, without anyone's email", () => {
  const board = { night: "2026-12-20", counts: { farms: 1, at_risk: 1, alerts: 1, opened: 0, not_checked: 0, requests: 1 },
    farms: [{ farm_id: "farm-1", name: "Home farm", owner: "Ramesh", village_id: "v-1", status: "ok", at_risk: true, simulated: false, alert: { status: "active", first_frost: "2026-12-21T02:00:00+05:30" } }] };
  const input = { board, users: [{ user_id: "u-1", name: "Mohan", email: "m@example.org", role: "farmer", status: "pending", village_ids: ["v-1"] }],
    villages: [{ village_id: "v-1", name: "Khandauli" }], zones: [{ zone_id: "z-1", name: "Fields", village_id: "v-1", weather: "real", forecast: {} }] };
  const report = tonightReport(input, "en", "2026-12-20T16:00:00Z"), text = JSON.stringify(report);
  assert.deepEqual(report.sections[1].table.rows, [["Ramesh", "Home farm", "Khandauli", report.sections[1].table.rows[0][3]]]);
  assert.match(text, /Waiting for approval/);
  assert.doesNotMatch(text, /@|u-1|farm-1|z-1|practice weather|undefined/);
  board.farms[0].simulated = true;
  assert.match(JSON.stringify(tonightReport(input, "en")), /not real warnings/);
  assert.match(fileName("tonight-report", new Date("2026-12-20T19:00:00Z")), /^pehle-tonight-report-2026-12-21\.pdf$/);  // India's date
});

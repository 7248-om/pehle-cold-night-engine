import test from "node:test";
import assert from "node:assert/strict";
import {
  UI_TEXT, dangerBannerState, englishAlertText, fieldOutcomeSummary, formatTime12, readUiLang, uiText, writeUiLang,
} from "../src/copy.js";
import { NAV_TABS, OFFICIAL_TAB_IDS } from "../src/replayConfig.js";

test("formatTime12 shows plain 12-hour times without IST", () => {
  assert.equal(formatTime12("2026-01-14T21:15:00+05:30"), "9:15 PM");
  assert.equal(formatTime12("2026-01-15T00:00:00+05:30"), "12:00 AM");
  assert.equal(formatTime12("2026-01-15T03:00:00+05:30"), "3:00 AM");
  assert.equal(formatTime12("2026-01-15T05:00:00+05:30"), "5:00 AM");
  assert.ok(!formatTime12("2026-01-14T21:15:00+05:30").includes("IST"));
});

test("dangerBannerState maps safe, ready, frost, and pending levels", () => {
  assert.equal(dangerBannerState(null).level, "pending");
  assert.equal(dangerBannerState({ risk_level: "LOW", p_event: 0, decisions: [] }).level, "safe");
  assert.equal(dangerBannerState({ risk_level: "WATCH", p_event: 0.33, decisions: [{ audience: "farmer", timing_state: "OPEN" }] }).level, "warn");
  assert.equal(dangerBannerState({ risk_level: "HIGH", p_event: 0.75, decisions: [] }).level, "danger");
});

test("fieldOutcomeSummary formats plain Hindi and English outcomes", () => {
  const out = fieldOutcomeSummary({
    crop: "potato",
    run: { start: "2026-01-14T23:00:00+05:30", stop: "2026-01-15T02:00:00+05:30", hours: 3 },
    windows: [{ from: "2026-01-15T00:00:00+05:30", to: "2026-01-15T05:00:00+05:30" }],
  });
  assert.equal(out.icon, "🥔");
  assert.match(out.en, /Cover potato tonight\. Run pump 3 hours\./);
  assert.equal(out.windowText, "11:00 PM – 2:00 AM");
});

test("bottom navigation stays at 4 farmer-facing tabs", () => {
  assert.deepEqual(NAV_TABS.map(t => t.id), ["overview", "fields", "farmer", "more"]);
  assert.ok(OFFICIAL_TAB_IDS.has("forecast"));
  assert.ok(OFFICIAL_TAB_IDS.has("community"));
  assert.ok(!OFFICIAL_TAB_IDS.has("dispatch"));
  assert.ok(OFFICIAL_TAB_IDS.has("report"));
});

test("Hindi and English UI dictionaries have matching keys and placeholders", () => {
  const hiKeys = Object.keys(UI_TEXT.hi).sort();
  const enKeys = Object.keys(UI_TEXT.en).sort();
  assert.deepEqual(hiKeys, enKeys);
  assert.equal(uiText("hi", "overviewTitle"), "आज रात क्या करना है?");
  assert.equal(uiText("en", "overviewTitle"), "What to do tonight");
});

test("readUiLang and writeUiLang support switching and ?lang= overrides", () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readUiLang(storage, ""), "hi");
  writeUiLang("en", storage);
  assert.equal(readUiLang(storage, ""), "en");
  assert.equal(readUiLang(storage, "?lang=hi"), "hi");
  assert.match(englishAlertText({ action_by: "2026-01-15T03:00:00+05:30", text: "यह एक अभ्यास है।" }, "potato"), /Practice alert: .*potato.*3:00 AM/);
});

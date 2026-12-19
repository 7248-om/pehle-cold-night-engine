import test from "node:test";
import assert from "node:assert/strict";
import { nightCards, tasksAreSeparate } from "../src/multiNight.js";

test("multi-night cards keep each night's tasks separate and flag missing forecasts", () => {
  const payload = {
    nights: [
      {
        night: "2026-01-14",
        farm_id: "farm-F07",
        status: "ok",
        source: "demo-placeholder-snapshot",
        fields_at_risk: 2,
        tasks: [{ night: "2026-01-14", field_id: "A", action: "cover", crew_h: 4, pump_h: 0 }],
        skipped: [],
        crew_h: 4,
        pump_h: 0,
        benefit_inr: 46500,
      },
      {
        night: "2026-01-16",
        farm_id: "farm-F07",
        status: "missing_forecast",
        tasks: [],
        skipped: [],
        missing_reason_en: "No stored forecast is available for 2026-01-16.",
        missing_reason_hi: "2026-01-16 के लिए कोई पूर्वानुमान उपलब्ध नहीं है।",
      },
    ],
  };

  assert.equal(tasksAreSeparate(payload), true);
  const en = nightCards(payload, "en");
  assert.equal(en[0].missing, false);
  assert.equal(en[0].tasks.length, 1);
  assert.equal(en[1].missing, true);
  assert.match(en[1].missingMessage, /2026-01-16/);
  const hi = nightCards(payload, "hi");
  assert.match(hi[1].missingMessage, /पूर्वानुमान/);

  const leaked = {
    nights: [{ night: "2026-12-17", status: "ok", tasks: [{ night: "2026-01-14", field_id: "A" }] }],
  };
  assert.equal(tasksAreSeparate(leaked), false);
  assert.equal(nightCards(leaked)[0].tasks.length, 0);
});

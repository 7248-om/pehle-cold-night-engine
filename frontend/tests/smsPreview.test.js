import test from "node:test";
import assert from "node:assert/strict";
import { smsSegments } from "../src/smsPreview.js";

test("computes UCS-2 single and multi-segment counts for Hindi messages", () => {
  assert.deepEqual(smsSegments(""), { chars: 0, segments: 0, encoding: "UCS-2 (Unicode)" });

  const shortHindi = "यह एक अभ्यास है। रात तीन बजे से पहले सलाह देखें।";
  assert.ok(shortHindi.length <= 70);
  assert.deepEqual(smsSegments(shortHindi), {
    chars: shortHindi.length,
    segments: 1,
    encoding: "UCS-2 (Unicode)",
  });

  const potatoAlert =
    "यह एक अभ्यास है। पाले से आलू की हरी पत्तियों को नुकसान हो सकता है। " +
    "सुबह तीन बजे से पहले स्थानीय कृषि विभाग की सलाह देखें। काम पूरा होने पर ही हो गया दबाएँ।";
  assert.deepEqual(smsSegments(potatoAlert), {
    chars: potatoAlert.length,
    segments: Math.ceil(potatoAlert.length / 67),
    encoding: "UCS-2 (Unicode)",
  });
});

test("uses GSM-7 limits when text is pure ASCII", () => {
  assert.deepEqual(smsSegments("Test alert"), {
    chars: 10,
    segments: 1,
    encoding: "GSM-7",
  });
});

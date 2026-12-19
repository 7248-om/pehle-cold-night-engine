import test from "node:test";
import assert from "node:assert/strict";
import { ageText, alertPhase, captureText, cropNames, messageNote } from "../src/alertView.js";

test("the screen follows the stored night, not the tab or the clock", () => {
  assert.equal(alertPhase(null), "waiting");
  assert.equal(alertPhase({ alert: null }), "quiet");
  assert.equal(alertPhase({ alert: { opened_at: null } }), "new");
  assert.equal(alertPhase({ alert: { opened_at: "2026-01-14T21:15:00+05:30" } }), "open");
});

test("crop names join naturally and repeat once", () => {
  const fields = [{ crop: "potato" }, { crop: "mustard" }, { crop: "potato" }];
  assert.equal(cropNames(fields, "hi"), "आलू और सरसों");
  assert.equal(cropNames(fields, "en"), "potato and mustard");
  assert.equal(cropNames([{ crop: "wheat" }], "en"), "wheat");
  assert.equal(cropNames([], "en"), "");
});

test("forecast age and capture date are always spelled out", () => {
  assert.equal(ageText(0, "en"), "0 min");
  assert.equal(ageText(15, "hi"), "15 मिनट");
  assert.equal(ageText(180, "en"), "3 h");
  assert.equal(ageText(195, "hi"), "3 घंटे 15 मिनट");
  assert.match(captureText("2026-01-14T21:00:00+05:30", "en"), /14 Jan 2026, 9:00 PM/);
  assert.match(captureText("2026-01-14T21:00:00+05:30", "hi"), /2026, 9:00 PM/);
});

test("the WhatsApp note never claims more than the server knows", () => {
  assert.equal(messageNote(undefined), null);
  assert.equal(messageNote({ status: "sending" }).key, "waSending");
  assert.equal(messageNote({ status: "accepted" }).key, "waAccepted");
  assert.equal(messageNote({ channel: "messages", status: "accepted" }).key, "macSent");
  assert.deepEqual(messageNote({ channel: "messages", status: "failed", reason: "mac" }), { tone: "warn", key: "macFailed" });
  assert.equal(messageNote({ status: "delivered" }).key, "waDelivered");
  assert.equal(messageNote({ status: "failed", reason: "join" }).key, "waJoin");
  assert.deepEqual(messageNote({ status: "failed", reason: "not_allowed" }), { tone: "warn", key: "waNotAllowed" });
  assert.equal(messageNote({ status: "failed", reason: "other" }).key, "waFailed");
});

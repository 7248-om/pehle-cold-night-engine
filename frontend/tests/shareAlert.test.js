import test from "node:test";
import assert from "node:assert/strict";
import { buildShareDraft } from "../src/shareAlert.js";

test("buildShareDraft labels simulated drafts in EN and HI and never marks delivered", () => {
  const en = buildShareDraft({ lang: "en", simulated: true, text: "Check potato field\nBefore 11 PM" });
  assert.equal(en.delivered, false);
  assert.equal(en.simulated, true);
  assert.match(en.subject, /Demo|Simulated/);
  assert.match(en.plainText, /Check potato field\r\nBefore 11 PM/);
  assert.equal(new URL(en.whatsappUrl).searchParams.get("text"), en.plainText);
  assert.equal(new URL(en.mailtoUrl).searchParams.get("body"), en.plainText);

  const hi = buildShareDraft({ lang: "hi", simulated: true, text: "आलू की जाँच करें" });
  assert.equal(hi.delivered, false);
  assert.match(hi.subject, /अभ्यास/);
  assert.equal(new URL(hi.whatsappUrl).searchParams.get("text"), hi.plainText);
  assert.equal(new URL(hi.mailtoUrl).searchParams.get("body"), hi.plainText);
});

test("a practice alert from the real website is shared as practice, never as a real warning", () => {
  const draft = buildShareDraft({ lang: "en", simulated: true, practice: true, text: "Frost possible" });
  assert.match(draft.subject, /Practice · Not a real warning/);
  assert.doesNotMatch(draft.plainText, /Demo/);
  assert.equal(buildShareDraft({ lang: "en", simulated: false, practice: true, text: "x" }).subject, "Pehle · Frost risk");
});

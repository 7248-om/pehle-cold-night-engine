import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cropName, errorText, eventName, serverText, toHindi } from "../src/live/hindi.js";

const source = name => readFileSync(new URL(`../../backend/live/${name}.py`, import.meta.url), "utf8");
// Only a broken or hand-written request can cause these, so the general Hindi error is enough.
const TECHNICAL = /^(Unknown (route|role|work request|crop and stage|photo option)|Unsupported method|Use (GET|POST)|Expected a JSON|(Unknown|Missing) fields|role must|village_ids must|language must|placeholder must|position must|status must|weather must|action_costs needs|resources needs|Each (field|action)|Field ids must|Choose admin or farmer|Users already exist)/;

test("every message a person can meet has Hindi", () => {
  const found = new Set();
  for (const file of ["api", "auth", "photos", "work", "guest"]) {
    for (const m of source(file).matchAll(/(?:bad|forbid|PhotoError|raise ValueError)\("([^"]+)"\)|(?:LiveProblem|AuthError)\(\d+, "[A-Z_]+",\s*"([^"]+)"\)/g)) found.add(m[1] || m[2]);
  }
  const night = source("night");
  for (const m of night.slice(night.indexOf("reasons = {"), night.indexOf("skipped = [")).matchAll(/: "([^"]+)"/g)) found.add(m[1]);
  for (const m of night.slice(night.indexOf('"assumptions": [')).matchAll(/^ +"([^"]+)"[,\]]/gm)) found.add(m[1]);
  assert.ok(found.size > 60, `only ${found.size} messages found; has the source moved?`);
  assert.deepEqual([...found].filter(text => !TECHNICAL.test(text) && !toHindi(text)), []);
});

test("messages with numbers, crops and audit entries are translated", () => {
  assert.equal(serverText("2 of 2 models", "hi"), "2 में से 2 मॉडल");
  assert.match(errorText(new Error("An invitation was just sent. Wait 10 minutes."), "hi"), /10 मिनट/);
  assert.match(errorText(new Error("name must be 1–80 characters."), "hi"), /^नाम: 1 से 80/);
  assert.match(errorText(new Error("We could not send the email to this address. Ask your coordinator to add it, then try again."), "hi"), /ईमेल नहीं भेज सके/);
  assert.equal(cropName("potato", "green_foliage", "hi"), "आलू · हरी पत्तियाँ");
  assert.equal(cropName("potato", "green_foliage", "en"), "potato · green foliage");
  assert.equal(eventName("zone.weather", "hi"), "अभ्यास मौसम बदला");
});

test("English is unchanged and a rare technical error still reads as Hindi", () => {
  assert.equal(errorText(new Error("Sign in again."), "en"), "Sign in again.");
  assert.equal(errorText(new Error("पहले बाकी काम भेजें।"), "hi"), "पहले बाकी काम भेजें।");
  assert.doesNotMatch(errorText(new Error("Unsupported method."), "hi"), /[A-Za-z]/);
});

test("every audit action the server writes has a label", () => {
  const actions = [...source("api").matchAll(/"((?:user|farm|zone|village|photo|alert|forecast|rule|settings|auth|email|role|farmer)\.[a-z_]+)"/g)].map(m => m[1]);
  for (const m of source("work").matchAll(/op (?:==|in) \(?"([a-z]+)"(?:, "([a-z]+)")?/g)) actions.push(...m.slice(1).filter(op => op && op !== "preview").map(op => `work.${op}`));
  assert.ok(actions.length > 20 && actions.includes("work.observe"));
  assert.deepEqual([...new Set(actions)].filter(a => eventName(a, "hi") === a), []);
});

import test from "node:test";
import assert from "node:assert/strict";
import { LABELS, label, readLang, writeLang } from "../src/coordLabels.js";

const placeholders = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();

test("both languages have the same keys and placeholders", () => {
  assert.deepEqual(Object.keys(LABELS.hi).sort(), Object.keys(LABELS.en).sort());
  for (const key of Object.keys(LABELS.en)) {
    assert.deepEqual(placeholders(LABELS.hi[key]), placeholders(LABELS.en[key]), key);
  }
});

test("labels fill placeholders and fall back to English", () => {
  assert.equal(label("hi", "callList", { n: 7 }), "कॉल सूची · 7 से संपर्क करना है");
  assert.equal(label("xx", "flagged", { n: 2 }), "2 flagged");
});

test("the Hindi is marked as an unreviewed draft", () => {
  assert.match(LABELS.hi.draftNote, /मसौदा/);
  assert.match(LABELS.en.toggle, /draft/);
});

test("the language choice is remembered for the session only", () => {
  const store = new Map();
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(readLang(storage), "en");
  writeLang("hi", storage);
  assert.equal(readLang(storage), "hi");
});

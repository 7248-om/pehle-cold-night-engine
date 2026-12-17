import test from "node:test";
import assert from "node:assert/strict";
import { GLOSSARY } from "../src/glossary.js";

const REQUIRED_TERMS = [
  "cost-loss",
  "model agreement",
  "effective leaf temperature",
  "action window",
];

test("glossary defines all required technical terms in one plain sentence", () => {
  for (const term of REQUIRED_TERMS) {
    const def = GLOSSARY[term];
    assert.equal(typeof def, "string", `missing glossary entry for ${term}`);
    assert.ok(def.trim().length > 15, `${term} definition is too short`);
    assert.ok(def.endsWith("."), `${term} definition should end with a period`);
  }
});

test("glossary definitions avoid unsupported accuracy or deployment claims", () => {
  for (const [term, def] of Object.entries(GLOSSARY)) {
    assert.doesNotMatch(
      def,
      /\b(crops saved|lives saved|deployed|validated|ai-powered|measured leaf)\b/i,
      `${term} makes an unsupported claim`
    );
    assert.match(
      def,
      /\b(illustrative|replay|simulated|not a)\b/i,
      `${term} should keep simulated/illustrative framing`
    );
  }
});

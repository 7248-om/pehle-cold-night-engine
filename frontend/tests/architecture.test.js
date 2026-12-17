import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { STATUS, STEPS } from "../src/architecture.js";

const template = readFileSync(new URL("../../infra/template.yaml", import.meta.url), "utf8");
const resources = new Set([...template.matchAll(/^ {2}([A-Za-z0-9]+):\s*$/gm)].map(m => m[1]));

test("every named AWS resource exists in the SAM template", () => {
  for (const s of STEPS) {
    for (const name of s.resources) assert.ok(resources.has(name), `${name} is not in infra/template.yaml`);
  }
});

test("every step has a known status and nothing claims to be live", () => {
  for (const s of STEPS) {
    assert.ok(STATUS[s.status], `${s.step} has unknown status ${s.status}`);
    const text = [s.step, s.demo, s.aws, STATUS[s.status]].join(" ");
    assert.doesNotMatch(text, /\b(live|deployed on|in production|running on AWS)\b/i, s.step);
  }
});

test("steps marked emulated or defined name a resource; only 'not built' may name none", () => {
  for (const s of STEPS) assert.equal(s.resources.length === 0, s.status === "none", s.step);
});

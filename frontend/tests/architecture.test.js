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

test("only optional or not-built steps name no AWS resource", () => {
  for (const s of STEPS) assert.equal(s.resources.length === 0, ["none", "optional"].includes(s.status), s.step);
});

test("the hosted build marks only parts that run on AWS, using hosted resources", async () => {
  const { stepsFor } = await import("../src/architecture.js");
  const hosted = stepsFor("aws");
  assert.deepEqual(stepsFor("local"), STEPS);
  const onAws = hosted.filter(s => s.status === "aws");
  assert.equal(onAws.length, 3);
  for (const s of onAws) {
    assert.ok(s.resources.includes("HostedFunction"), s.step);
    for (const name of s.resources) assert.ok(resources.has(name), name);
  }
  assert.equal(hosted.find(s => s.step === "Messages to real people").status, "none");
  for (const step of ["Night check starts", "Reminders and flags", "Hindi voice", "Messages to real people"]) {
    assert.notEqual(hosted.find(s => s.step === step).status, "aws", step);
  }
});

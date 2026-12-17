import test from "node:test";
import assert from "node:assert/strict";
import { STORY } from "../src/story.js";
import { FARMER_PROFILES, REPLAY_TICKS, ROLES, TABS } from "../src/replayConfig.js";

test("every story beat points at a real tick, tab, farmer and role", () => {
  const ticks = new Set(REPLAY_TICKS.map(t => t.iso));
  const tabs = new Set(TABS.map(t => t.id));
  const farmers = new Set(FARMER_PROFILES.map(f => f.farmerId));
  for (const beat of STORY) {
    assert.ok(ticks.has(beat.tick), `${beat.id} tick`);
    assert.ok(tabs.has(beat.tab), `${beat.id} tab`);
    assert.ok(farmers.has(beat.farmerId), `${beat.id} farmer`);
    assert.ok(ROLES.includes(beat.role), `${beat.id} role`);
    assert.ok(beat.title && beat.caption, `${beat.id} text`);
  }
});

test("beats have unique ids and never move the clock backwards", () => {
  assert.equal(new Set(STORY.map(b => b.id)).size, STORY.length);
  const times = STORY.map(b => Date.parse(b.tick));
  assert.deepEqual(times, [...times].sort((a, b) => a - b));
});

test("story never starts before the first forecast", () => {
  assert.ok(Date.parse(STORY[0].tick) >= Date.parse(REPLAY_TICKS[1].iso));
});

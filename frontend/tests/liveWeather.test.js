import test from "node:test";
import assert from "node:assert/strict";
import { fetchLive, liveUrl, summarize } from "../src/liveWeather.js";

const json = { hourly: {
  time: ["2026-12-18T20:00", "2026-12-18T21:00", "2026-12-18T22:00", "2026-12-18T23:00"],
  temperature_2m_gfs_global: [14, 12.5, 11.1, 10.4],
  temperature_2m_icon_global: [13, 10, 8.2, null],
} };

test("live url asks only for the public forecast point", () => {
  const url = new URL(liveUrl());
  assert.equal(url.hostname, "api.open-meteo.com");
  assert.equal(url.searchParams.get("models"), "gfs_global,icon_global");
  assert.equal(url.searchParams.get("latitude"), "27.32");
});

test("summary reports minima, spread and disagreement from the current hour", () => {
  const s = summarize(json, "2026-12-18T21:10", "2026-12-18T21:10", 12);
  assert.equal(s.from, "2026-12-18T21:00");
  assert.deepEqual(s.models.map(m => [m.model, m.min_c, m.at]),
    [["gfs_global", 10.4, "2026-12-18T23:00"], ["icon_global", 8.2, "2026-12-18T22:00"]]);
  assert.equal(s.spread_c, 2.2);
  assert.equal(s.disagree, false);
});

test("empty responses and outages fail clearly", async () => {
  assert.throws(() => summarize({}, "2026-12-18T21:00"), /no hourly data/);
  await assert.rejects(fetchLive({ simulateOutage: true }), /Simulated provider outage/);
  await assert.rejects(fetchLive({ fetcher: async () => ({ ok: false, status: 503 }) }), /answered 503/);
  const json2 = await fetchLive({ fetcher: async () => ({ ok: true, json: async () => json }) });
  assert.equal(json2, json);
});

import test from "node:test";
import assert from "node:assert/strict";
import { buildNight, degrees, earlierForecast, isFrosty, liveNight, momentAt, plotLayout, positionOf, shortfall, tempAt, workAt } from "../src/nightScene.js";

const at = h => `2026-01-${h >= 21 ? 14 : 15}T${String(h % 24).padStart(2, "0")}:00:00+05:30`;
const row = (id, crop, position, limit, start, temps, windows, coverBy) => ({
  field_id: id, crop, position, t_crit_c: limit, t_crit_is_placeholder: false, windows, cover_by: coverBy,
  hourly: temps.map((field_c, i) => ({ hour: at((start + i) % 24), field_c })) });
const evening = { status: "ok", forecast_fetched_at: at(21), fields: [
  row("C", "wheat", "high", -1.1, 21, [6, 5, 4, 3, 2], []),
  row("A", "potato", "low", 0, 21, [5, 4, 3, 1, -1], [{ from: at(1), to: at(1) }], at(0))] };
const midnight = { status: "ok", forecast_fetched_at: at(0), fields: [
  row("C", "wheat", "high", -1.1, 0, [2, 1, 0], []),
  row("A", "potato", "low", 0, 0, [0.5, -0.04, -2], [{ from: at(1), to: at(2) }], at(0))] };

test("a newer forecast replaces only the hours it covers", () => {
  const night = buildNight([evening, midnight]);
  assert.deepEqual(night.hours, [21, 22, 23, 0, 1, 2].map(at));
  assert.deepEqual(night.fields.map(f => f.id), ["A", "C"]);
  assert.deepEqual(night.fields[0].temps, [5, 4, 3, 0.5, -0.04, -2]);
  assert.deepEqual(night.fields[0].frost, [false, false, false, false, true, true]);
  assert.equal(buildNight([{ status: "no_forecast" }]), null);
});

test("the scene asks for the forecast before midnight only when it needs it", () => {
  assert.equal(earlierForecast(evening), null);
  assert.equal(earlierForecast(midnight), "2026-01-14T18:29:00.000Z");
  assert.equal(earlierForecast({ status: "no_forecast" }), null);
});

test("temperatures move in a straight line between hours and stay inside the night", () => {
  const field = buildNight([evening]).fields[0];
  assert.equal(tempAt(field, 0.5), 4.5);
  assert.equal(tempAt(field, 4), -1);
  assert.equal(isFrosty(field, 3.9), false);
  assert.equal(isFrosty(field, 4), true);
  assert.equal(degrees(-0.04), "0.0°C");
  assert.equal(degrees(-1.14), "−1.1°C");
});

test("work shows only while the plan has it", () => {
  const pump = { action: "irrigate", by: at(1), stop: at(3) }, cover = { action: "cover", by: at(2) };
  const ms = h => Date.parse(at(h));
  assert.deepEqual([0, 1, 3].map(h => workAt(pump, ms(h))), ["pump-waiting", "pump", null]);
  assert.deepEqual([1, 2].map(h => workAt(cover, ms(h))), ["cover-waiting", "cover"]);
  assert.equal(workAt(cover, ms(0), at(23)), "cover");
  assert.equal(workAt(cover, ms(4), undefined, ms(3)), "cover-missed");
  assert.equal(workAt(cover, ms(4), at(2), ms(3)), "cover");
  assert.equal(workAt(undefined, ms(0)), null);
});

test("a covering job is called too long only when the hours prove it", () => {
  const night = { ...buildNight([evening, midnight]), now: at(23) };
  const saved = [{ field_id: "A", action: "cover", crew_minutes: 240 }];
  const pump = [{ field_id: "A", action: "irrigate" }];
  const crew = { people: 3, crew_minutes: 360 };
  assert.deepEqual(shortfall(saved, pump, night, crew), { id: "A", crop: "potato", need: 4, left: 3, by: at(0) });
  assert.equal(shortfall(saved, pump, night, { people: 4, crew_minutes: 360 }), null);
  assert.equal(shortfall(saved, saved, night, crew), null);
  assert.equal(shortfall(undefined, pump, night, crew), null);
});

test("each hour has one message, and frost comes first", () => {
  const night = buildNight([evening, midnight]);
  const tasks = [{ field_id: "A", action: "irrigate", by: at(0), stop: at(6) }];
  assert.deepEqual([0, 1, 3, 4, 5].map(i => momentAt(night, tasks, i).kind), ["start", "sinking", "pump", "frost", "end"]);
  assert.deepEqual(momentAt(night, tasks, 4.5).ids, ["A"]);
  assert.equal(positionOf(night, at(8)), 5);
});

const live = { status: "ok", forecast_fetched_at: at(20), fields: [
  { field_id: "B", name: "Canal side", crop: "wheat", position: "high", threshold_c: -1.1, threshold_is_placeholder: false, frost_windows: [],
    hourly: [4, 5].map((field_c, i) => ({ hour: at(21 + i), field_c })) },
  { field_id: "A", name: "Near road", crop: "potato", position: "low", threshold_c: 0, threshold_is_placeholder: true,
    frost_windows: [{ from: at(22), to: at(22) }], hourly: [1, -1].map((field_c, i) => ({ hour: at(21 + i), field_c })) }],
  tasks: [{ field_id: "A", action: "irrigate", start: at(21), stop: at(22) }, { field_id: "B", action: "cover", by: at(22) }] };

test("a live farm keeps its own field names, limits, frost hours and tasks", () => {
  const night = liveNight(live);
  assert.deepEqual(night.fields.map(f => [f.name, f.limit, f.placeholder, f.frost]),
    [["Near road", 0, true, [false, true]], ["Canal side", -1.1, false, [false, false]]]);
  assert.deepEqual(night.tasks, [{ field_id: "A", action: "irrigate", by: at(21), stop: at(22) },
    { field_id: "B", action: "cover", by: at(22), stop: null }]);
  assert.equal(liveNight({ status: "no_forecast" }), null);
  assert.equal(liveNight({ ...live, fields: [{ field_id: "A" }] }), null);
});

test("a night that does not cool is not described as cold air settling", () => {
  const warm = { ...live, fields: live.fields.map(f => ({ ...f, frost_windows: [], hourly: [6, 6, 7].map((field_c, i) => ({ hour: at(21 + i), field_c })) })) };
  assert.equal(momentAt(liveNight(warm), [], 1).kind, "clear");
});

test("one to ten fields fit on the slope without overlapping", () => {
  for (let n = 1; n <= 10; n++) {
    const plots = plotLayout(Array.from({ length: n }, () => ({ position: "low" })));
    assert.equal(plots.length, n);
    plots.forEach(({ quad }, i) => {
      for (const [x, y] of quad) assert.ok(x >= 0 && x <= 900 && y >= 50 && y <= 440, `${n}/${i}: ${x},${y}`);
      if (i) assert.ok(quad[0][0] > plots[i - 1].quad[1][0] && quad[3][0] >= plots[i - 1].quad[2][0], `${n}/${i} overlaps`);
    });
  }
  assert.equal(plotLayout([{ position: "low" }, { position: "high" }])[1].columns, 9);
});

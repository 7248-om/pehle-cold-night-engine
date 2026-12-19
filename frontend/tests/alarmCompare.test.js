import test from "node:test";
import assert from "node:assert/strict";
import { capturesUpTo, fieldDeadlines } from "../src/alarmCompare.js";

const night = hour => `2026-01-${hour >= 20 ? 14 : 15}T${String(hour).padStart(2, "0")}:00:00+05:30`;
const field = (id, by) => ({ field_id: id, crop: id, t_crit_is_placeholder: id === "B",
  windows: by === null ? [] : [{ from: night(by + 1), to: night(5) }], ...(by !== null && { cover_by: night(by) }) });
const plan = (at, a, b) => ({ status: "ok", forecast_fetched_at: night(at), fields: [field("A", a), field("B", b), field("C", null)] });

test("a deadline that moved keeps the earlier one; one that did not is listed once", () => {
  const [a, b, c] = fieldDeadlines([plan(21, 2, 1), plan(0, 1, 1)]);
  assert.deepEqual([a.by, a.forecast, a.was], [night(1), night(0), { by: night(2), forecast: night(21) }]);
  assert.deepEqual([b.by, b.was, b.placeholder], [night(1), null, true]);
  assert.deepEqual([c.by, c.frost], [null, false]);
});

test("a deadline already past when its forecast arrived is never shown as advice", () => {
  const [a] = fieldDeadlines([plan(21, 2, 1), plan(0, 1, 1), plan(3, 2, 2)]);
  assert.equal(a.by, night(1));
  const [late] = fieldDeadlines([plan(3, 2, 2)]);
  assert.deepEqual([late.by, late.frost], [null, true]);
});

test("only forecasts known at the replay time are used", () => {
  assert.deepEqual(capturesUpTo("2026-01-14T20:30:00+05:30"), []);
  assert.deepEqual(capturesUpTo("2026-01-14T21:15:00+05:30"), [night(21)]);
  assert.deepEqual(capturesUpTo(night(0)), [night(21), night(0)]);
  assert.deepEqual(fieldDeadlines([]), []);
});

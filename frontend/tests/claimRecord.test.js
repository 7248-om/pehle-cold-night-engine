import test from "node:test";
import assert from "node:assert/strict";
import { claimRows, clearDraft, damagedFields, readDraft, writeDraft } from "../src/claimRecord.js";

const field = (field_id, crop) => ({ field_id, crop, threshold_c: 0, threshold_is_placeholder: crop === "mustard", models_met: 4, model_count: 4 });
const night = {
  fields: [field("A", "potato"), field("B", "mustard"), field("C", "wheat")],
  observations: { A: "changes", B: "changes", C: "unsure" },
  alert: { fields_at_risk: [{ field_id: "A" }] },
  tasks: [{ field_id: "A", action: "cover", by: "02", stop: null }],
  skipped: [{ field_id: "B", reason: "no_resources" }],
  completed: { A: "08" },
};

test("only fields the farmer marked as changed are in the record", () => {
  assert.deepEqual(damagedFields(night).map(f => f.field_id), ["A", "B"]);
  assert.deepEqual(damagedFields({ fields: night.fields, observations: null }), []);
  assert.deepEqual(claimRows(null), []);
});

test("each row keeps the plan, what was marked done, why work was skipped and placeholder limits", () => {
  const [a, b] = claimRows(night);
  assert.deepEqual([a.task.action, a.markedDone, a.skipped, a.alerted, a.placeholder], ["cover", "08", null, true, false]);
  assert.deepEqual([b.task, b.markedDone, b.skipped, b.alerted, b.placeholder], [null, null, "no_resources", false, true]);
});

test("photos and notes belong to one night and are released when it changes", t => {
  const freed = [];
  t.mock.method(URL, "revokeObjectURL", url => freed.push(url));
  writeDraft("R1", { photos: [{ id: "p", field: "A", url: "blob:1" }] });
  writeDraft("R1", { notes: { A: "black leaves" } });
  assert.equal(readDraft("R1").photos.length, 1);
  assert.equal(readDraft("R1").notes.A, "black leaves");
  assert.deepEqual(readDraft("R2"), { runId: "R2", photos: [], notes: {} });
  assert.deepEqual(freed, ["blob:1"]);
  clearDraft();
  assert.equal(readDraft("R2").photos.length, 0);
});

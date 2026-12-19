// The crop damage record: what this night already stored for each field the farmer marked as changed,
// plus photos and notes the farmer adds. It never decides that frost caused the damage.
export const MAX_PHOTOS = 3; // per field

export const damagedFields = night => (night?.fields ?? []).filter(f => night.observations?.[f.field_id] === "changes");

export function claimRows(night) {
  return damagedFields(night).map(field => {
    const id = field.field_id, task = night.tasks?.find(t => t.field_id === id) ?? null;
    return {
      id, crop: field.crop, limit: field.threshold_c, placeholder: field.threshold_is_placeholder,
      models: field.models_met, modelCount: field.model_count,
      alerted: !!night.alert?.fields_at_risk?.some(f => f.field_id === id),
      task: task && { action: task.action, by: task.by, stop: task.stop ?? null },
      markedDone: night.completed?.[id] ?? null, // when the farmer said so, not when the work happened
      skipped: task ? null : night.skipped?.find(s => s.field_id === id)?.reason ?? null,
    };
  });
}

// Photos and notes live in this tab's memory only: never uploaded, gone after a reload, sign-out or new night.
let draft = { runId: null, photos: [], notes: {} };
export function clearDraft() {
  draft.photos.forEach(p => URL.revokeObjectURL(p.url));
  draft = { runId: null, photos: [], notes: {} };
}
export function readDraft(runId) {
  if (draft.runId !== runId) { clearDraft(); draft.runId = runId; }
  return draft;
}
export function writeDraft(runId, change) {
  draft = { ...readDraft(runId), ...change };
  return draft;
}

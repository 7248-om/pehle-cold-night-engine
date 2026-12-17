import { modelLabel } from "./chartLayout.js";

const LABELS = {
  farmer: "Farmer",
  shelter: "Shelter",
  volunteer: "Volunteer",
};

// Compare two replay decision responses: new models added and per-audience score/cutoff changes.
export function revisionDiff(previous, current) {
  if (!previous?.decisions || !current?.decisions) return null;
  const prevModels = new Set(Object.keys(previous.hourly ?? {}));
  const addedModels = Object.keys(current.hourly ?? {})
    .filter(name => !prevModels.has(name))
    .map(modelLabel);

  const byAudience = new Map(previous.decisions.map(d => [d.audience, d]));
  const rows = current.decisions.map(curr => {
    const prev = byAudience.get(curr.audience);
    const beforeAlert = Boolean(prev?.should_alert);
    const afterAlert = Boolean(curr.should_alert);
    return {
      audience: curr.audience,
      label: LABELS[curr.audience] ?? curr.audience,
      before: prev ? prev.p_event : null,
      after: curr.p_event,
      threshold: curr.threshold,
      beforeAlert,
      afterAlert,
      flipped: prev ? beforeAlert !== afterAlert : false,
    };
  });

  return { addedModels, rows };
}

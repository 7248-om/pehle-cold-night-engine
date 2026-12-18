// Side-by-side crop rules for the demo farmers: boundary, how many models meet it, cutoff, decision.
// Inputs are decisions responses already returned by the API plus the crop catalogue.
export function cropCompare(results, catalogue) {
  return results.filter(r => r?.data).map(({ profile, data }) => {
    const farmer = data.decisions?.find(d => d.audience === "farmer") ?? {};
    const crop = catalogue?.crops?.find(c => c.crop === data.crop && c.stage === data.stage)
      ?? catalogue?.crops?.find(c => c.crop === data.crop) ?? {};
    const modelCount = data.hourly ? Object.keys(data.hourly).length : null;
    const score = typeof farmer.p_event === "number" ? farmer.p_event : data.p_event;
    return {
      farmerId: profile.farmerId,
      name: profile.label.split(" (")[0],
      crop: data.crop,
      stage: (data.stage ?? "").replaceAll("_", " "),
      boundaryC: crop.damage_threshold_c ?? data.damage_threshold_c ?? null,
      placeholder: Boolean(crop.is_demo_placeholder),
      modelsMet: modelCount != null && typeof score === "number" ? Math.round(score * modelCount) : null,
      modelCount,
      score,
      cutoff: farmer.threshold ?? null,
      alert: Boolean(farmer.should_alert),
    };
  });
}

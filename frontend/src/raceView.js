// Turn the settled results of one or more claim attempts into what the screen shows:
// who reserved the bundle, who was refused, and which bundle the refused volunteer is offered.

export function raceOutcome(bundleId, actors, results) {
  const won = results.map((r, i) => ({ r, actor: actors[i] }))
    .find(x => x.r.status === "fulfilled");
  const lost = results.map((r, i) => ({ r, actor: actors[i] }))
    .filter(x => x.r.status === "rejected" && x.r.reason?.code === "ALREADY_CLAIMED");
  const failure = results.find(r => r.status === "rejected" && r.reason?.code !== "ALREADY_CLAIMED")?.reason ?? null;
  return {
    bundleId,
    race: actors.length > 1,
    winner: won ? { volunteerId: won.r.value.volunteer_id, claimedAt: won.r.value.claimed_at } : null,
    losers: lost.map(x => ({ volunteerId: x.actor, alternative: x.r.reason.alternativeBundleId ?? null })),
    failure,
  };
}

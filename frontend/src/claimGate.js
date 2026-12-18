// Gate volunteer bundle claims to the open volunteer action window unless in scripted practice mode.

// approval is dispatch.approval: null (gate off, the default), "awaiting_approval" or "approved" (T6.5).
export function canClaim(decision, practice = false, approval = null) {
  if (approval === "awaiting_approval") return false;
  if (practice) return true;
  return decision?.timing_state === "OPEN";
}

export function claimLockMessage(decision, practice = false, approval = null) {
  if (canClaim(decision, practice, approval)) return null;
  if (approval === "awaiting_approval") return "Waiting for the coordinator to approve the pickup plan.";
  if (decision?.timing_state === "EXPIRED") return "Pickup window closed.";
  if (decision?.timing_state === "CLEARED") return "Pickup alert cleared by forecast update.";
  return "Pickup window opens 03:00 IST";
}

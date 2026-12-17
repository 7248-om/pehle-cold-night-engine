// Gate volunteer bundle claims to the open volunteer action window unless in scripted practice mode.

export function canClaim(decision, practice = false) {
  if (practice) return true;
  return decision?.timing_state === "OPEN";
}

export function claimLockMessage(decision, practice = false) {
  if (canClaim(decision, practice)) return null;
  if (decision?.timing_state === "EXPIRED") return "Pickup window closed.";
  if (decision?.timing_state === "CLEARED") return "Pickup alert cleared by forecast update.";
  return "Pickup window opens 03:00 IST";
}

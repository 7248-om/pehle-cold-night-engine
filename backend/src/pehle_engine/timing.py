"""Time-aware decisions for one night of forecast captures."""

from datetime import datetime, timedelta

from .forecast import IST

# Illustrative preparation buffers before the earliest forecast hazard.
ACTIONS = {
    "farmer": (120, "Review the local crop advisory."),
    "shelter": (60, "Check available beds and prepare blankets."),
    "volunteer": (30, "Confirm the pickup point and reserve a bundle."),
}


def timestamp(value):
    dt = datetime.fromisoformat(value)
    if dt.utcoffset() is None:
        raise ValueError("Replay timestamps require a UTC offset")
    return dt.astimezone(IST)


def action_window(result, audience, start):
    rows = [row for series in result["assessment"]["hourly"].values() for row in series]
    if audience == "farmer":
        candidates = [r for r in rows if r["meets_rule"]]
        coldest = min(rows, key=lambda r: r["effective_c"])
    else:
        boundary = result["zone_exposure"]["threshold_c"]
        candidates = [r for r in rows if r["temp_2m_c"] <= boundary]
        coldest = min(rows, key=lambda r: r["temp_2m_c"])
    # A single-model near miss can exceed the cost-loss cutoff.
    target = min(timestamp(r["hour"]) for r in candidates or [coldest])
    minutes, action = ACTIONS[audience]
    deadline = target - timedelta(minutes=minutes)
    if deadline <= start:
        deadline = target
    if deadline <= start:
        return None
    return {"start": start.isoformat(), "end": deadline.isoformat(),
            "target_hour": target.isoformat(), "action": action}


def single_rule_trigger(history):
    """Illustrative comparison only: one air cutoff that alerts every audience at once.

    Uses the same zone boundary and forecasts as Pehle, without per-audience cost-loss cutoffs.
    """
    boundary = None
    for at, result in history:
        boundary = result["zone_exposure"]["threshold_c"]
        rows = (row for series in result["assessment"]["hourly"].values() for row in series)
        if any(row["temp_2m_c"] <= boundary for row in rows):
            return {"first_trigger": at.isoformat(), "boundary_c": boundary}
    return {"first_trigger": None, "boundary_c": boundary}


def timed_decisions(history, now):
    """Keep the first observed trigger while reporting current scores separately."""
    latest = history[-1][1]
    latest["single_rule"] = single_rule_trigger(history)
    for decision in latest["decisions"]:
        audience = decision["audience"]
        decision.update(first_crossing=None, action_window=None, timing_state="WAITING")
        for at, result in history:
            prior = next(d for d in result["decisions"] if d["audience"] == audience)
            if not prior["should_alert"]:
                continue
            window = action_window(result, audience, at)
            decision.update(first_crossing=at.isoformat(), action_window=window,
                            crossing_reason=prior["reason"])
            if not decision["should_alert"]:
                decision["timing_state"] = "CLEARED"
            elif not window or now >= timestamp(window["end"]):
                decision["timing_state"] = "EXPIRED"
            else:
                decision["timing_state"] = "OPEN"
            break
    return latest

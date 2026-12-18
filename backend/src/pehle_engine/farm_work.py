"""Versioned farmer inputs and actions for the synthetic night."""
from datetime import timedelta
from .fields import integer
from .timing import timestamp


def resources(body, night):
    required = {"revision", "people", "hours_each", "pump", "cloth_fields", "diesel_l"}
    if set(body) != required:
        raise ValueError("Supply people, hours, pump windows, cloth and diesel.")
    people, hours = body["people"], body["hours_each"]
    integer(people, 0, 24)
    integer(hours, 0, 10)
    integer(people * hours, 0, 24)
    for key, maximum in (("cloth_fields", 3), ("diesel_l", 1000)):
        if body[key] is not None:
            integer(body[key], 0, maximum)
    if not isinstance(body["pump"], list) or len(body["pump"]) > 10:
        raise ValueError("Supply up to ten pump windows.")
    start = timestamp(night + "T21:00:00+05:30")
    stop = start + timedelta(hours=10)
    windows = []
    total = 0
    last = start
    for item in body["pump"]:
        if not isinstance(item, dict) or set(item) != {"from", "to"} or not all(
                isinstance(v, str) for v in item.values()):
            raise ValueError("Invalid pump window.")
        a, b = timestamp(item["from"]), timestamp(item["to"])
        if not last <= a < b <= stop or any(t.second or t.microsecond for t in (a, b)):
            raise ValueError("Use ordered, non-overlapping pump windows between 21:00 and 07:00.")
        if windows and a == last:
            windows[-1]["to"] = b.isoformat()
        else:
            windows.append({"from": a.isoformat(), "to": b.isoformat()})
        total += int((b-a).total_seconds() // 60)
        last = b
    return dict(people=people, hours_each=hours, pump=windows, cloth_fields=body["cloth_fields"],
                diesel_l=body["diesel_l"], crew_minutes=60*people*hours, pump_minutes=total)


def change(action, body, row, at, capture):
    previous = row.get("work", [{}])[-1]
    if action == "resources":
        return dict(state="resources_entered", resources=resources(body, row["night"]))
    raise ValueError("Unknown farm step.")

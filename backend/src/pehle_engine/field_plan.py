"""Read-only, deterministic plans for the synthetic replay."""
from dataclasses import asdict, replace
from datetime import timedelta
from hashlib import sha256
import json
from statistics import median

from .fields import DATA, load_field_fixture, integer
from .models import HourlyForecast, FrostWindow
from .timing import timestamp
from .frost_window import interpolate_hourly, field_temperature, agreement, frost_windows, run_schedule
from .triage import options_for, solve_exact, solve_greedy, explain, sensitivity
from .explanations import explain_skipped


def captures():
    base = json.loads((DATA / "sample_forecast_snapshot.placeholder.json").read_text())
    return [base, *json.loads((DATA / "forecast_updates.demo.json").read_text())["updates"]]


def prepare(fixture, captures, as_of, conservative=False, overrides=None, availability=None, blocked=()):
    """Inputs for one solve: per-field rows, options, skip reasons and a feasibility test.

    `blocked` holds (from, to) ISO intervals when the pump cannot run. Returns None before
    the first forecast capture.
    """
    now = timestamp(as_of)
    available = [c for c in captures if timestamp(c["fetched_at"]) <= now]
    if not available:
        return None
    capture = max(available, key=lambda c: timestamp(c["fetched_at"]))
    fetched = timestamp(capture["fetched_at"])
    series = [interpolate_hourly([HourlyForecast(**h) for h in rows])
              for rows in capture["models"].values()]
    times = [timestamp(h.hour) for h in series[0]]
    if any([timestamp(h.hour) for h in s] != times for s in series):
        raise ValueError("Model hours differ")
    origin = times[0].replace(hour=18)
    if origin > times[0]:
        origin -= timedelta(days=1)
    hours = [int((t - origin).total_seconds() / 3600) for t in times]

    def iso(h):
        return (origin + timedelta(hours=h)).isoformat()

    night = tuple((int(fixture["night"][k][:2]) - 18) % 24 for k in ("start", "end"))
    resources = replace(fixture["resources"], **(overrides or {}))
    for limit in vars(resources).values():
        integer(limit, 0, 24)
    fields = fixture["fields"]
    profiles = fixture["actions"]
    rows, options, reasons = [], {}, {}
    for field in fields:
        key = field.field_id
        rule = fixture["rules"][field.crop, field.stage]
        threshold = rule["damage_threshold_c"]
        exposure = rule.get("minimum_exposure_hours", 1)
        models = [[field_temperature(h, field, fixture["pooling"]) for h in s] for s in series]
        curves = [[v["field_c"] for v in m] for m in models]
        margins, score, text = agreement(curves, hours, threshold, exposure, conservative)
        hourly = [dict(hour=iso(hours[i]), interpolated=series[0][i].interpolated,
                       margin_c=margins[i], **{k: median(v[k] for v in col) for k in col[0]})
                  for i, col in enumerate(zip(*models))]
        windows = frost_windows(hours, [v["field_c"] for v in hourly], threshold, margins, exposure)
        row = dict(field_id=key, crop=field.crop, stage=field.stage, position=field.position,
                   t_crit_c=threshold, t_crit_is_placeholder=rule["is_demo_placeholder"],
                   margin_c=max(margins), hourly=hourly, score_pm=score, score_text=text,
                   windows=[{"from": iso(w.first), "to": iso(w.last)} for w in windows],
                   run=None, start_passed=False, naive_hours=night[1]-night[0],
                   fuel_saved_l_estimate=0, fuel_saved_inr_estimate=0)
        rows.append(row)
        if not windows:
            reasons[key] = "no_window"
            continue
        span = FrostWindow(windows[0].first, windows[-1].last)
        p = profiles["irrigate"]
        run = run_schedule(span, p, night)
        litres = (row["naive_hours"] - run.hours) * p.rate_l_per_h
        row.update(run=dict(action=p.action, start=iso(run.start), stop=iso(run.stop),
                            hours=run.hours, min_run_h=p.min_run_h, stop_rule_note=p.stop_rule_note),
                   start_passed=now > timestamp(iso(run.start)), fuel_saved_l_estimate=litres,
                   fuel_saved_inr_estimate=litres * fixture["fuel_price_inr_per_l"])
        row["cover_by"] = iso(span.first - profiles["cover"].lead_h)
        options[key] = [o for o in options_for(field, profiles, score, run.hours)
                        if now <= timestamp(row["run"]["start"] if o.pump_h else row["cover_by"])]
        if not options[key]:
            reasons[key] = "too_late"
    runs = {r["field_id"]: r["run"] for r in rows}

    deadlines = {r["field_id"]: r.get("cover_by") for r in rows}

    def feasible(chosen):
        # One physical pump. Adjacent half-open runs may share an endpoint.
        intervals = sorted((runs[o.field_id]["start"], runs[o.field_id]["stop"])
                           for o in chosen if o.pump_h)
        if availability is not None:
            if any(not any(w["from"] <= a and b <= w["to"] for w in availability["pump"])
                   for a, b in intervals):
                return False
            cloth, fuel = availability["cloth_fields"], availability["diesel_l"]
            if cloth is not None and sum(o.action == "cover" for o in chosen) > cloth:
                return False
            if fuel is not None and sum(o.pump_h for o in chosen) * profiles["irrigate"].rate_l_per_h > fuel:
                return False
            # Divisible preparation work, earliest deadline first.
            jobs = sorted((timestamp(runs[o.field_id]["start"] if o.pump_h else deadlines[o.field_id]),
                           o.crew_h) for o in chosen)
            work = 0
            for deadline, hours_needed in jobs:
                work += hours_needed * 3600
                if work > availability["people"] * (deadline - now).total_seconds():
                    return False
        if any(timestamp(a) < timestamp(to) and timestamp(fr) < timestamp(b)
               for a, b in intervals for fr, to in blocked):
            return False
        return all(end <= start for (_, end), (start, _) in zip(intervals, intervals[1:]))

    return dict(now=now, capture=capture, fetched=fetched, rows=rows, options=options,
                reasons=reasons, resources=resources, feasible=feasible, fields=fields,
                profiles=profiles)


def build_field_plan(fixture, captures, as_of, conservative=False, overrides=None, availability=None):
    p = prepare(fixture, captures, as_of, conservative, overrides, availability)
    if p is None:
        return dict(status="no_forecast", simulated=True, as_of=timestamp(as_of).isoformat())
    now, capture, fetched, rows = p["now"], p["capture"], p["fetched"], p["rows"]
    fields, options, reasons, resources, feasible = (p[k] for k in (
        "fields", "options", "reasons", "resources", "feasible"))
    exact_plan = solve_exact(fields, options, resources, feasible)
    exact = explain(exact_plan, fields, options, reasons, resources)
    runs = {r["field_id"]: r["run"] for r in rows}
    skipped_explained = tuple(explain_skipped(fields, options, reasons, resources, feasible, exact_plan, runs))
    exact = replace(exact, skipped=skipped_explained)
    greedy = solve_greedy(fields, options, resources, feasible)
    greedy["chosen"] = [asdict(o) for o in greedy["chosen"]]
    plan = dict(**asdict(exact), solver="exact-enumeration", resources=asdict(resources),
                greedy=greedy, sensitivity=sensitivity(fields, options, resources, exact.total_benefit_inr, feasible))
    inputs = [capture["models"], fetched.isoformat(), now.isoformat(), conservative, repr(fixture), asdict(resources), availability]
    digest = sha256(json.dumps(inputs, sort_keys=True).encode()).hexdigest()
    return dict(status="ok", simulated=True, farm_id=fixture["farm"]["farm_id"], as_of=now.isoformat(),
                forecast_fetched_at=fetched.isoformat(), conservative=conservative, fields=rows,
                plan=plan, inputs_hash="sha256:" + digest,
                assumptions=["Field cooling, costs, fuel and effectiveness use demo placeholders.",
                             "Hourly gaps use linear interpolation. Model agreement is not a probability.",
                             "Conservative margin uses half the hourly spread with a 0.5 °C floor."])


def read_plan(query, role, actor, clock, get_captures):
    allowed = {"as_of", "conservative", "crew_hours", "pump_hours"}
    if set(query) - allowed:
        raise ValueError("Unknown field plan parameter")
    data = load_field_fixture()
    if role != "coordinator" and (role != "farmer" or actor != data["farm"]["farmer_id"]
                                  or set(query) - {"as_of", "conservative"}):
        raise PermissionError("This field plan requires access to Sita’s farm")
    mode = query.get("conservative", "false")
    if mode not in ("true", "false"):
        raise ValueError("Expected true or false")
    overrides = {}
    for key in ("crew_hours", "pump_hours"):
        if key in query:
            value = str(query[key])
            if not value.isascii() or not value.isdigit() or len(value) > 2:
                raise ValueError("Expected whole hours from 0 to 24")
            integer(int(value), 0, 24)
            overrides[key] = int(value)
    at = query.get("as_of", clock)
    timestamp(at)
    return build_field_plan(data, get_captures(at), at, mode == "true", overrides)

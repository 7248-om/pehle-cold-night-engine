"""Read-only comparisons for the synthetic farm: strategies, resource advice, outages and money.

Every figure is illustrative. Benefit is the solver's agreement-weighted value minus the
placeholder action cost. Diesel is priced separately and never deducted from it.
"""
from dataclasses import replace
from datetime import timedelta
from itertools import product

from .field_plan import prepare
from .explanations import explain_skipped
from .models import ActionOption
from .fields import integer, load_field_fixture
from .timing import timestamp
from .triage import solve_exact, solve_greedy

MAX_EXTRA_HOURS = 6


def _cost(fields, option):
    field = next(f for f in fields if f.field_id == option.field_id)
    return field.action_costs[option.action]["cost_inr"]


def _summary(name, chosen, fields, profiles, price, resources, feasible=True, note=""):
    pump = sum(o.pump_h for o in chosen)
    litres = pump * profiles["irrigate"].rate_l_per_h
    crew = sum(o.crew_h for o in chosen)
    return dict(
        scenario=name,
        tasks=[dict(field_id=o.field_id, action=o.action) for o in sorted(chosen, key=lambda o: o.field_id)],
        fields_protected=len(chosen),
        action_cost_inr=sum(_cost(fields, o) for o in chosen),
        crew_h=crew, pump_h=pump, fuel_l=litres, fuel_inr=litres * price,
        net_benefit_inr=sum(o.benefit_inr for o in chosen),
        feasible=feasible and crew <= resources.crew_hours and pump <= resources.pump_hours,
        note=note)


def _all_plans(fields, options, resources, feasible):
    """Every feasible combination with at most one positive option per field."""
    choices = [[None] + [o for o in options.get(f.field_id, ()) if o.benefit_inr > 0] for f in fields]
    for combo in product(*choices):
        chosen = tuple(o for o in combo if o)
        if (sum(o.crew_h for o in chosen) <= resources.crew_hours
                and sum(o.pump_h for o in chosen) <= resources.pump_hours and feasible(chosen)):
            yield chosen


def budget_plan(fields, options, resources, feasible, target, price, rate):
    """Lowest cash outlay (action cost plus diesel) that still protects `target` fields."""
    best = None
    for chosen in _all_plans(fields, options, resources, feasible):
        if len(chosen) < target:
            continue
        spend = sum(_cost(fields, o) for o in chosen) + sum(o.pump_h for o in chosen) * rate * price
        rank = (spend, -sum(o.benefit_inr for o in chosen), tuple(sorted((o.field_id, o.action) for o in chosen)))
        if best is None or rank < best[0]:
            best = rank, chosen
    return None if best is None else best[1]


def resource_advice(fields, options, resources, feasible, current):
    """Smallest extra crew and pump hours that protect one more field than now."""
    def protected(extra_crew, extra_pump):
        bigger = replace(resources, crew_hours=resources.crew_hours + extra_crew,
                         pump_hours=resources.pump_hours + extra_pump)
        return solve_exact(fields, options, bigger, feasible)

    found = None
    for total in range(1, 2 * MAX_EXTRA_HOURS + 1):
        for crew in range(0, min(total, MAX_EXTRA_HOURS) + 1):
            pump = total - crew
            if pump > MAX_EXTRA_HOURS:
                continue
            plan = protected(crew, pump)
            if len(plan.chosen) > len(current.chosen):
                found = crew, pump, plan
                break
        if found:
            break
    if not found:
        return dict(found=False, bound_h=MAX_EXTRA_HOURS,
                    why=f"No increase of up to {MAX_EXTRA_HOURS} crew and {MAX_EXTRA_HOURS} pump hours protects another field.")
    crew, pump, plan = found
    before = {o.field_id for o in current.chosen}
    added = [o for o in plan.chosen if o.field_id not in before]
    crew_only = len(protected(MAX_EXTRA_HOURS, 0).chosen) > len(current.chosen)
    pump_only = len(protected(0, MAX_EXTRA_HOURS).chosen) > len(current.chosen)
    names = ", ".join(f"{o.action} on {o.field_id}" for o in added)
    why = (f"With {crew} more crew hour(s) and {pump} more pump hour(s), the plan adds {names}. "
           f"Illustrative benefit before diesel rises by ₹{plan.total_benefit_inr - current.total_benefit_inr:,}.")
    if not crew_only and not pump_only:
        why += " Adding only crew hours or only pump hours is not enough."
    return dict(found=True, extra_crew_h=crew, extra_pump_h=pump,
                adds=[dict(field_id=o.field_id, action=o.action, crew_h=o.crew_h, pump_h=o.pump_h) for o in added],
                benefit_gain_inr=plan.total_benefit_inr - current.total_benefit_inr,
                crew_only_works=crew_only, pump_only_works=pump_only, why=why)


def _blocked(text, now):
    """'HH:00-HH:00' inside the 21:00–07:00 night that contains `now`, as ISO times."""
    bad = ValueError("Use pump_down=HH:00-HH:00 inside 21:00–07:00")
    parts = text.split("-") if isinstance(text, str) else []
    if len(parts) != 2 or any(len(p) != 5 or p[2] != ":" or p[3:] != "00"
                              or not p[:2].isdigit() for p in parts):
        raise bad
    offsets = [(int(p[:2]) - 21) % 24 for p in parts]
    if any(int(p[:2]) > 23 for p in parts) or not offsets[0] < offsets[1] <= 10:
        raise bad
    evening = now.replace(hour=21, minute=0, second=0, microsecond=0)
    if now.hour < 12:
        evening -= timedelta(days=1)
    return tuple((evening + timedelta(hours=h)).isoformat() for h in offsets)


def compare(fixture, captures, as_of, overrides=None, target=None, pump_down=None):
    now = timestamp(as_of)
    blocked = (_blocked(pump_down, now),) if pump_down else ()
    expected = prepare(fixture, captures, as_of, False, overrides, blocked=blocked)
    if expected is None:
        return dict(status="no_forecast", simulated=True, as_of=now.isoformat())
    safe = prepare(fixture, captures, as_of, True, overrides, blocked=blocked)
    fields, profiles, resources = expected["fields"], expected["profiles"], expected["resources"]
    price, rate = fixture["fuel_price_inr_per_l"], profiles["irrigate"].rate_l_per_h

    def solve(p):
        return solve_exact(fields, p["options"], resources, p["feasible"])

    recommended = solve(expected)
    conservative = solve(safe)
    greedy = solve_greedy(fields, expected["options"], resources, expected["feasible"])["chosen"]
    goal = len(recommended.chosen) if target is None else target
    cheapest = budget_plan(fields, expected["options"], resources, expected["feasible"], goal, price, rate)

    def strategy(name, chosen, p, why):
        if chosen is None:
            return dict(strategy=name, feasible=False, target=goal,
                        why=f"No plan protects {goal} field(s) with these resources.")
        return dict(_summary(name, chosen, fields, profiles, price, resources),
                    strategy=name, target=goal, why=why)

    strategies = [
        strategy("recommended", recommended.chosen, expected,
                 "Highest illustrative benefit before diesel within crew and pump hours."),
        strategy("budget", cheapest, expected,
                 f"Lowest action and diesel spend that still protects {goal} field(s)."),
        strategy("conservative", conservative.chosen, safe,
                 "Highest benefit after widening the temperature margin when models disagree."),
    ]

    # Overnight irrigation: one pump running 21:00–07:00 for every field with a window.
    night_h = expected["rows"][0]["naive_hours"]
    overnight = []
    for row in expected["rows"]:
        field = next(f for f in fields if f.field_id == row["field_id"])
        if row["windows"] and "irrigate" in field.allowed_actions:
            gross = row["score_pm"] * field.value_inr * profiles["irrigate"].effectiveness_pm // 1_000_000
            cost = field.action_costs["irrigate"]
            overnight.append(ActionOption(field.field_id, "irrigate", cost["crew_h"], night_h,
                                  gross - cost["cost_inr"], row["score_pm"]))
    scenarios = [
        _summary("no_action", (), fields, profiles, price, resources, note="Nothing is done."),
        _summary("overnight_irrigation", tuple(overnight), fields, profiles, price, resources,
                 feasible=len(overnight) <= 1,
                 note="Runs the one pump all night for each field with a window. One pump cannot serve two fields at once."),
        _summary("greedy", tuple(greedy), fields, profiles, price, resources,
                 note="Picks the best benefit per crew hour first."),
        _summary("recommended", recommended.chosen, fields, profiles, price, resources,
                 note="Exact search over every combination."),
        _summary("conservative", conservative.chosen, fields, profiles, price, resources,
                 note="Exact search with the wider margin."),
    ]
    runs = {r["field_id"]: r["run"] for r in expected["rows"]}
    skipped = explain_skipped(fields, expected["options"], expected["reasons"], resources,
                              expected["feasible"], recommended, runs, blocked)
    return dict(status="ok", simulated=True, as_of=now.isoformat(),
                forecast_fetched_at=expected["fetched"].isoformat(),
                resources=dict(crew_hours=resources.crew_hours, pump_hours=resources.pump_hours),
                pump_down=dict(zip(("from", "to"), blocked[0])) if blocked else None,
                skipped=skipped,
                strategies=strategies, resource_advice=resource_advice(
                    fields, expected["options"], resources, expected["feasible"], recommended),
                scenarios=scenarios,
                assumptions=["All costs, values, diesel rates and effectiveness are demo placeholders.",
                             "Estimated benefit before diesel is agreement-weighted and excludes diesel, shown separately.",
                             "Model agreement is not a probability. Nothing here is a measured return."])



def read_compare(query, role, actor, clock, get_captures):
    allowed = {"as_of", "crew_hours", "pump_hours", "target", "pump_down"}
    if set(query) - allowed:
        raise ValueError("Unknown comparison parameter")
    data = load_field_fixture()
    if role != "coordinator":
        raise PermissionError("Comparisons are for the coordinator view")
    overrides = {}
    for key in ("crew_hours", "pump_hours", "target"):
        if key in query:
            value = str(query[key])
            if not value.isascii() or not value.isdigit() or len(value) > 2:
                raise ValueError("Expected a whole number from 0 to 24")
            integer(int(value), 0, 24 if key != "target" else len(data["fields"]))
            if key != "target":
                overrides[key] = int(value)
    target = int(query["target"]) if "target" in query else None
    at = query.get("as_of", clock)
    timestamp(at)
    return compare(data, get_captures(at), at, overrides, target, query.get("pump_down"))

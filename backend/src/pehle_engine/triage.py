"""Bounded integer optimisation for one simulated farm."""
from dataclasses import replace
from fractions import Fraction
from .models import ActionOption, TriagePlan, TriageChoice


def options_for(field, profiles, score, hours):
    for name in field.allowed_actions:
        cost = field.action_costs[name]
        gross = score * field.value_inr * profiles[name].effectiveness_pm // 1_000_000
        yield ActionOption(field.field_id, name, cost["crew_h"], hours if name == "irrigate" else 0,
                           gross - cost["cost_inr"], score)


def solve_exact(fields, options, resources, feasible=None):
    if len(fields) > 10:
        raise ValueError("At most ten fields")
    ordered = sorted(fields, key=lambda f: f.field_id)
    best = None
    checked = 0

    def visit(i, crew, pump, total, chosen):
        nonlocal best, checked
        if i == len(ordered):
            checked += 1
            rank = (-total, crew, tuple(o.field_id for o in chosen), tuple(o.action for o in chosen))
            if best is None or rank < best[0]:
                best = rank, chosen
            return
        visit(i + 1, crew, pump, total, chosen)
        field = ordered[i]
        for o in options.get(field.field_id, ()):
            if (o.action in field.allowed_actions and o.benefit_inr > 0
                    and crew + o.crew_h <= resources.crew_hours
                    and pump + o.pump_h <= resources.pump_hours
                    and (feasible is None or feasible(chosen + (o,)))):
                visit(i + 1, crew + o.crew_h, pump + o.pump_h, total + o.benefit_inr, chosen + (o,))

    visit(0, 0, 0, 0, ())
    return TriagePlan(best[1], (), -best[0][0], checked)


def solve_greedy(fields, options, resources, feasible=None):
    # Rank by benefit per crew hour. Pump hours remain a hard constraint.
    choices = [o for f in fields for o in options.get(f.field_id, ())
               if o.action in f.allowed_actions and o.benefit_inr > 0]
    selected = {}
    crew, pump = resources.crew_hours, resources.pump_hours
    for o in sorted(choices, key=lambda x: (-Fraction(x.benefit_inr, x.crew_h), x.field_id, x.action)):
        if o.field_id not in selected and o.crew_h <= crew and o.pump_h <= pump:
            if feasible and not feasible((*selected.values(), o)):
                continue
            selected[o.field_id] = o
            crew -= o.crew_h
            pump -= o.pump_h
    return dict(chosen=list(selected.values()), total_benefit_inr=sum(o.benefit_inr for o in selected.values()))


def explain(plan, fields, options, reasons, resources):
    chosen = tuple(TriageChoice(**vars(o), why=f"{o.score_pm}/1000 agreement on ₹{f.value_inr:,} at risk")
                   for o in sorted(plan.chosen, key=lambda x: -x.benefit_inr)
                   for f in fields if f.field_id == o.field_id)
    crew = resources.crew_hours - sum(o.crew_h for o in chosen)
    pump = resources.pump_hours - sum(o.pump_h for o in chosen)
    labels = {"no_window": "No action needed in this simulation.",
              "too_late": "Start time has passed.",
              "negative_benefit": "Estimated benefit does not exceed cost.",
              "action_not_allowed": "No eligible action.",
              "no_resources": f"Remaining capacity is {crew} crew h and {pump} pump h."}
    skipped = []
    for f in fields:
        key = f.field_id
        if any(o.field_id == key for o in chosen):
            continue
        choices = options.get(key, [])
        reason = reasons.get(key, "no_resources" if any(o.benefit_inr > 0 for o in choices)
                             else "negative_benefit" if choices else "action_not_allowed")
        skipped.append(dict(field_id=key, reason=reason, why=labels[reason]))
    return replace(plan, chosen=chosen, skipped=tuple(skipped))


def sensitivity(fields, options, resources, total, feasible=None):
    return {f"extra_{kind}_hour_gain_inr": solve_exact(fields, options,
            replace(resources, **{key: getattr(resources, key) + 1}), feasible).total_benefit_inr - total
            for kind, key in (("crew", "crew_hours"), ("pump", "pump_hours"))}

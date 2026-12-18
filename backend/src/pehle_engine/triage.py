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


def solve_exact(fields, options, resources):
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
                    and pump + o.pump_h <= resources.pump_hours):
                visit(i + 1, crew + o.crew_h, pump + o.pump_h, total + o.benefit_inr, chosen + (o,))

    visit(0, 0, 0, 0, ())
    return TriagePlan(best[1], (), -best[0][0], checked)

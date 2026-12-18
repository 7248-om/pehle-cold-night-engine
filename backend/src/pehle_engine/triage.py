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


def solve_greedy(fields, options, resources):
    # Rank by benefit per crew hour. Pump hours remain a hard constraint.
    choices = [o for f in fields for o in options.get(f.field_id, ())
               if o.action in f.allowed_actions and o.benefit_inr > 0]
    selected = {}
    crew, pump = resources.crew_hours, resources.pump_hours
    for o in sorted(choices, key=lambda x: (-Fraction(x.benefit_inr, x.crew_h), x.field_id, x.action)):
        if o.field_id not in selected and o.crew_h <= crew and o.pump_h <= pump:
            selected[o.field_id] = o
            crew -= o.crew_h
            pump -= o.pump_h
    return dict(chosen=list(selected.values()), total_benefit_inr=sum(o.benefit_inr for o in selected.values()))

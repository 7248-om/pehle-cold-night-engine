"""Load the same labelled demo configuration in source and Lambda packages."""
from pathlib import Path
import json

from .models import ActionProfile, Field, ResourceInventory

DATA = Path(__file__).resolve().parents[1] / "data"
if not DATA.is_dir():
    DATA = DATA.parent.parent / "data"


def integer(value, low=0, high=None):
    if type(value) is not int or value < low or (high is not None and value > high):
        raise ValueError("Invalid integer in farm configuration")


def load_field_fixture(path=DATA / "fields.demo.json"):
    data = json.loads(Path(path).read_text())
    if data["simulated"] is not True or data["placeholder"] is not True:
        raise ValueError("Only simulated farms supported")
    rules = json.loads((DATA / "crops.json").read_text())["crops"]
    data["rules"] = {(r["crop"], r["stage"]): r for r in rules}
    data["resources"] = ResourceInventory(**data["resources"])
    for limit in vars(data["resources"]).values():
        integer(limit, 0, 24)
    integer(data["fuel_price_inr_per_l"])
    if data["pooling"]["w0_kmh"] <= 0 or data["pooling"]["d_max_c"] < 0:
        raise ValueError("Invalid pooling")
    profiles = {}
    for row in data["actions"]:
        p = ActionProfile(**row)
        integer(p.effectiveness_pm, 1, 1000)
        integer(p.min_run_h, 0, 10)
        integer(p.rate_l_per_h)
        for h in (p.lead_h, p.buffer_h):
            integer(h, 0, 3)
        profiles[p.action] = p
    if set(profiles) != {"irrigate", "cover"}:
        raise ValueError("Unknown protection profiles")
    data["actions"] = profiles
    fields = {}
    for row in data["fields"]:
        row["allowed_actions"] = tuple(row["allowed_actions"])
        f = Field(**row)
        if (f.field_id in fields or f.farm_id != data["farm"]["farm_id"]
                or (f.crop, f.stage) not in data["rules"] or not 0 <= f.depression <= 1
                or f.area_acres <= 0 or not f.placeholder):
            raise ValueError("Invalid demo field")
        integer(f.value_inr)
        for name in f.allowed_actions:
            if name not in profiles or name not in f.action_costs:
                raise ValueError("Unknown field action")
            integer(f.action_costs[name]["cost_inr"])
            integer(f.action_costs[name]["crew_h"], 1)
        fields[f.field_id] = f
    if not 1 <= len(fields) <= 10:
        raise ValueError("Expected one to ten fields")
    data["fields"] = tuple(fields[k] for k in sorted(fields))
    return data

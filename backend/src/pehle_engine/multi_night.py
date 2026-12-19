"""Read-only multi-night forecast comparison for one synthetic farm.

Compares dated forecasts independently without merging tasks or sharing crew
and pump hours across nights. Missing forecast dates are returned explicitly.
"""
from datetime import date
import json

from .fields import DATA, integer, load_field_fixture
from .field_plan import build_field_plan, captures as demo_captures
from .timing import timestamp

MAX_NIGHTS = 4
DEFAULT_NIGHTS = ("2026-01-14", "2026-12-17")


def _parse_night(value):
    if not isinstance(value, str):
        raise ValueError("Use YYYY-MM-DD dates for nights.")
    parsed = date.fromisoformat(value)
    if parsed.isoformat() != value:
        raise ValueError("Use YYYY-MM-DD dates for nights.")
    return value


def load_demo_night_forecasts():
    """Return dated forecast snapshots already stored in backend/data for agra-khandauli-01."""
    khandauli = json.loads((DATA / "khandauli.forecast.json").read_text(encoding="utf-8"))
    jan_captures = demo_captures()
    base_zone = jan_captures[0]["zone_id"]
    return {
        "2026-01-14": [{**cap, "zone_id": cap.get("zone_id", base_zone)} for cap in jan_captures],
        "2026-12-17": [khandauli],
    }


def _missing_entry(night, farm_id):
    return {
        "night": night,
        "farm_id": farm_id,
        "status": "missing_forecast",
        "simulated": True,
        "source": None,
        "forecast_fetched_at": None,
        "fields_at_risk": 0,
        "tasks": [],
        "skipped": [],
        "crew_h": 0,
        "pump_h": 0,
        "benefit_inr": 0,
        "missing_reason_en": f"No stored forecast is available for {night}.",
        "missing_reason_hi": f"{night} के लिए कोई पूर्वानुमान उपलब्ध नहीं है।",
    }


def compare_nights(fixture, forecasts_by_night, nights, overrides=None, conservative=False):
    """Build separate plans for each requested night on the same farm."""
    if not nights or len(nights) > MAX_NIGHTS:
        raise ValueError(f"Supply between 1 and {MAX_NIGHTS} nights.")
    farm_id = fixture["farm"]["farm_id"]
    zone_id = fixture["farm"]["zone_id"]
    seen = set()
    results = []

    for raw_night in nights:
        night = _parse_night(raw_night)
        if night in seen:
            raise ValueError(f"Duplicate night: {night}")
        seen.add(night)
        night_caps = forecasts_by_night.get(night)
        if not night_caps:
            results.append(_missing_entry(night, farm_id))
            continue
        for cap in night_caps:
            if cap.get("zone_id") != zone_id:
                raise ValueError(f"Forecast zone does not match {farm_id}.")
        as_of = f"{night}T21:15:00+05:30"
        built = build_field_plan(fixture, night_caps, as_of, conservative, overrides)
        if built.get("status") != "ok":
            results.append(_missing_entry(night, farm_id))
            continue
        plan = built["plan"]
        fields_by_id = {f["field_id"]: f for f in built["fields"]}
        tasks = []
        for choice in plan["chosen"]:
            row = fields_by_id[choice["field_id"]]
            run = row["run"] if choice["action"] == "irrigate" else None
            tasks.append(
                {
                    "night": night,
                    "field_id": choice["field_id"],
                    "crop": row["crop"],
                    "action": choice["action"],
                    "crew_h": choice["crew_h"],
                    "pump_h": choice["pump_h"],
                    "start": run["start"] if run else row.get("cover_by"),
                    "stop": run["stop"] if run else None,
                    "benefit_inr": choice["benefit_inr"],
                }
            )
        capture = next(
            (c for c in night_caps if timestamp(c["fetched_at"]).isoformat() == built["forecast_fetched_at"]),
            night_caps[0],
        )
        results.append(
            {
                "night": night,
                "farm_id": farm_id,
                "status": "ok",
                "simulated": True,
                "source": capture.get("source", "demo-placeholder-snapshot"),
                "forecast_fetched_at": built["forecast_fetched_at"],
                "fields_at_risk": sum(1 for f in built["fields"] if f["windows"]),
                "tasks": tasks,
                "skipped": plan["skipped"],
                "crew_h": sum(t["crew_h"] for t in tasks),
                "pump_h": sum(t["pump_h"] for t in tasks),
                "benefit_inr": plan["total_benefit_inr"],
            }
        )

    return {
        "status": "ok",
        "simulated": True,
        "farm_id": farm_id,
        "conservative": conservative,
        "nights": results,
        "available_nights": sorted(forecasts_by_night.keys()),
        "tasks_kept_separate": True,
        "assumptions": [
            "Each night is planned independently with its own resource pool.",
            "2026-01-14 uses the synthetic cold demo snapshot; 2026-12-17 uses the saved Open-Meteo capture.",
            "Missing forecast dates are shown explicitly rather than filled with guesses.",
        ],
    }


def read_multi_night(query, role, actor):
    allowed = {"nights", "crew_hours", "pump_hours", "conservative"}
    if set(query) - allowed:
        raise ValueError("Unknown multi-night parameter")
    data = load_field_fixture()
    if role != "coordinator" and (role != "farmer" or actor != data["farm"]["farmer_id"]):
        raise PermissionError("This comparison requires access to Sita’s farm")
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
    raw = query.get("nights", ",".join(DEFAULT_NIGHTS))
    nights = [part.strip() for part in raw.split(",") if part.strip()]
    return compare_nights(data, load_demo_night_forecasts(), nights, overrides, mode == "true")

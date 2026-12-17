"""Lambda handler: score risk and apply cost-loss thresholds across audiences."""

import json
from dataclasses import asdict
from pathlib import Path
from typing import Any

from pehle_engine import AudienceConfig, HourlyForecast, assess_night_risk, evaluate_cost_loss


CROPS = json.loads(
    (Path(__file__).resolve().parents[1] / "data" / "crops.json").read_text(encoding="utf-8")
)["crops"]


def handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    """Evaluate one night's forecast across farmer, shelter, and volunteer thresholds."""
    models_raw = event.get("models", {})
    model_forecasts = {
        model_name: [HourlyForecast(**point) for point in series]
        for model_name, series in models_raw.items()
    }
    crop_name = event.get("crop", "potato")
    crop = next((row for row in CROPS if row["crop"] == crop_name
                 and row["stage"] == event.get("stage", row["stage"])), None)
    if crop is None:
        raise ValueError("Unsupported crop or stage")
    if "damage_threshold_c" in event:
        crop = {
            **crop,
            "damage_threshold_c": float(event["damage_threshold_c"]),
            "is_demo_placeholder": True,
            "evidence": "Demo placeholder. The supplied override is not sourced.",
            "source": "",
        }
    damage_threshold_c = crop["damage_threshold_c"]
    assessment = assess_night_risk(model_forecasts, damage_threshold_c=damage_threshold_c)

    audiences = [
        AudienceConfig(
            audience="farmer", label=f"{crop_name} ({crop['stage']})",
            cost_weight=crop["cost_weight"], loss_weight=crop["loss_weight"],
        ),
        AudienceConfig(audience="shelter", label="Shelter Pre-Positioning", cost_weight=0.35, loss_weight=1.0),
        AudienceConfig(audience="volunteer", label="Volunteer Stock Move", cost_weight=0.45, loss_weight=0.9),
    ]
    decisions = [asdict(evaluate_cost_loss(assessment.p_event, cfg)) for cfg in audiences]

    return {
        "status": "ok",
        "crop_rule": crop,
        "notice": "Demo screening only. Weights are placeholders. Exposure duration is not evaluated.",
        "assessment": asdict(assessment),
        "decisions": decisions,
    }

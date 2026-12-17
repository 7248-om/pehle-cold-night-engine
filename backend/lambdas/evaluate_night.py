"""Lambda handler: score risk and apply cost-loss thresholds across audiences."""

from dataclasses import asdict
from typing import Any

from pehle_engine import AudienceConfig, HourlyForecast, assess_night_risk, evaluate_cost_loss


def handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    """Evaluate one night's forecast across farmer, shelter, and volunteer thresholds."""
    models_raw = event.get("models", {})
    model_forecasts = {
        model_name: [HourlyForecast(**point) for point in series]
        for model_name, series in models_raw.items()
    }
    damage_threshold_c = float(event.get("damage_threshold_c", 2.0))
    assessment = assess_night_risk(model_forecasts, damage_threshold_c=damage_threshold_c)

    audiences = [
        AudienceConfig(audience="farmer", label="Potato (Flowering)", cost_weight=0.2, loss_weight=1.0),
        AudienceConfig(audience="shelter", label="Shelter Pre-Positioning", cost_weight=0.35, loss_weight=1.0),
        AudienceConfig(audience="volunteer", label="Volunteer Stock Move", cost_weight=0.45, loss_weight=0.9),
    ]
    decisions = [asdict(evaluate_cost_loss(assessment.p_event, cfg)) for cfg in audiences]

    return {
        "status": "ok",
        "assessment": asdict(assessment),
        "decisions": decisions,
    }

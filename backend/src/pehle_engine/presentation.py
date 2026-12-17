"""Shared chart fields for both local storage adapters."""


def decision_view(run_id, result):
    assessment = result["assessment"]
    crop_rule = result["crop_rule"]
    return {
        "run_id": run_id,
        "as_of": result["as_of"],
        "forecast_at": result["forecast_at"],
        "age_minutes": result["age_minutes"],
        "simulated": result["simulated"],
        "zone_id": result["zone_id"],
        "crop": crop_rule["crop"],
        "stage": crop_rule["stage"],
        "damage_threshold_c": crop_rule["damage_threshold_c"],
        "zone_threshold_c": result["zone_exposure"]["threshold_c"],
        "risk_level": assessment["risk_level"],
        "strong_disagreement": assessment["strong_disagreement"],
        "uncertainty_source": assessment["uncertainty_source"],
        "uncertainty_band_c": assessment["uncertainty_band_c"],
        "p_event": assessment["p_event"],
        "zone_p_event": result["zone_exposure"]["p_event"],
        "hourly": assessment["hourly"],
        "heuristic": result["heuristic"],
        "decisions": result["decisions"],
        "single_rule": result.get("single_rule"),
    }

"""Lambda handler: score risk and apply cost-loss thresholds across audiences."""

import json
from dataclasses import asdict, replace
from pathlib import Path
from typing import Any

from pehle_engine import HourlyForecast, assess_night_risk, evaluate_cost_loss
from pehle_engine.cost_loss import audience_configs
from pehle_engine.risk_model import assess_zone_exposure
from pehle_engine.timing import timed_decisions, timestamp

DATA = Path(__file__).resolve().parents[1] / "data"
CROPS = json.loads((DATA / "crops.json").read_text(encoding="utf-8"))["crops"]
POLICY = json.loads((DATA / "cost_loss.demo.json").read_text(encoding="utf-8"))


def _explain_alerts(decisions, forecasts, crop, zone):
    """Re-score the same night with a uniform shift preserving dew-point spread."""
    pending = [d for d in decisions if d["should_alert"]]
    for step in range(1, 11):
        if not pending:
            return
        delta = step / 2
        warmer = {
            name: [replace(row, temp_2m_c=row.temp_2m_c + delta,
                           dew_point_c=row.dew_point_c + delta) for row in series]
            for name, series in forecasts.items()
        }
        scores = {
            "crop": assess_night_risk(warmer, crop["damage_threshold_c"],
                                      crop.get("minimum_exposure_hours", 0)).p_event,
            "zone_air": assess_zone_exposure(warmer, zone["threshold_c"])["p_event"],
        }
        for decision in pending:
            score = scores[decision["basis"]]
            if score <= decision["threshold"]:
                decision["sensitivity_note"] = (
                    f"If all hourly temperatures and dew points rose by {delta:g}°C, "
                    f"the score would fall to {score:.2f}, at or below the "
                    f"{decision['threshold']:.2f} alert threshold.")
                decision["warming_c"] = delta
                decision["warmer_p_event"] = score
        pending = [d for d in pending if "warming_c" not in d]
    for decision in pending:
        decision["sensitivity_note"] = (
            f"Even 5°C of uniform warming leaves this alert active. "
            f"The score must fall to {decision['threshold']:.2f} or below to clear it.")


def _score(event: dict[str, Any], crops, policy) -> dict[str, Any]:
    """Evaluate one night's forecast across farmer, shelter, and volunteer thresholds."""
    if event.get("status") == "error":
        return event
    forecast = event.get("snapshot", event)
    models_raw = forecast.get("models")
    if not models_raw or any(not rows for rows in models_raw.values()):
        return {"status": "error", "statusCode": 503,
                "error": {"code": "FORECAST_UNAVAILABLE", "retryable": True,
                          "message": "No usable forecast for this night."}}
    metadata = {k: event[k] for k in ("mode", "age_minutes", "stale", "warnings", "as_of")
                if k in event}
    model_forecasts = {
        model_name: [HourlyForecast(**point) for point in series]
        for model_name, series in models_raw.items()
    }
    crop_name = event.get("crop", "potato")
    crop = next((row for row in crops if row["crop"] == crop_name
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
    assessment = assess_night_risk(
        model_forecasts, damage_threshold_c, crop.get("minimum_exposure_hours", 0)
    )
    zone = assess_zone_exposure(model_forecasts, float(event.get("zone_threshold_c", 1.5)))

    zone_id = event.get("zone_id", forecast.get("zone_id", policy["default_zone_id"]))
    audiences = audience_configs(policy, zone_id, crop)
    crop = {**crop, "cost_weight": audiences[0].cost_weight, "loss_weight": audiences[0].loss_weight}
    decisions = []
    for cfg in audiences:
        farmer = cfg.audience == "farmer"
        likelihood = assessment.p_event if farmer else zone["p_event"]
        decision = asdict(evaluate_cost_loss(likelihood, cfg))
        decision["basis"] = "crop" if farmer else "zone_air"
        decisions.append(decision)
    _explain_alerts(decisions, model_forecasts, crop, zone)

    return {
        "status": "ok",
        **metadata,
        "zone_id": zone_id,
        "heuristic": True,
        "crop_rule": crop,
        "notice": "Demo screening only. Weights, zone boundary and likelihoods are illustrative.",
        "assessment": asdict(assessment),
        "zone_exposure": zone,
        "decisions": decisions,
    }


def handler(event: dict[str, Any], _context: Any = None, *,
            previous=(), crops=CROPS, policy=POLICY) -> dict[str, Any]:
    """Score captures available by the replay clock, preserving first crossings."""
    if event.get("status") == "error":
        return event
    demo = event.get("scenario") == "community.demo"
    if demo:
        base = json.loads((DATA / "sample_forecast_snapshot.placeholder.json").read_text())
        updates = json.loads((DATA / "forecast_updates.demo.json").read_text())["updates"]
    else:
        base = event.get("snapshot", event)
        updates = []
    if not base.get("fetched_at"):
        result = _score(event, crops, policy)
        for decision in result.get("decisions", []):
            decision.update(first_crossing=None, action_window=None, timing_state="UNTIMED")
        return result

    now = timestamp(event.get("as_of", base["fetched_at"]))
    history = list(previous)
    for capture in [base, *updates]:
        at = timestamp(capture["fetched_at"])
        if at > now:
            continue
        if history and at <= history[-1][0]:
            raise ValueError("Forecast captures must be strictly ordered")
        forecast = {"zone_id": base.get("zone_id", policy["default_zone_id"]), **capture}
        result = _score({**event, "snapshot": forecast}, crops, policy)
        if result["status"] == "error":
            return result
        history.append((at, result))

    if not history:
        return {"status": "error", "statusCode": 503,
                "error": {"code": "FORECAST_UNAVAILABLE", "retryable": True,
                          "message": "No forecast available at this replay time."}}
    latest = timed_decisions(history, now)
    latest.update(as_of=now.isoformat(), forecast_at=history[-1][0].isoformat(),
                  age_minutes=int((now - history[-1][0]).total_seconds() // 60),
                  simulated=demo or base.get("source") == "demo-placeholder-snapshot")
    return latest

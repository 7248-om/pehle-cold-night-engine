"""Illustrative cost-loss decisions with a strict p > C/L trigger."""

from dataclasses import dataclass
from fractions import Fraction
from math import isfinite

from .models import AudienceConfig


@dataclass(frozen=True)
class CostLossDecision:
    audience: str
    label: str
    p_event: float
    cost_weight: float
    loss_weight: float
    threshold: float
    should_alert: bool
    reason: str
    heuristic: bool = True


def _validate_number(name, value):
    if type(value) not in (int, float) or not isfinite(value):
        raise ValueError(f"{name} must be a finite number")


def threshold_ratio(cost_weight: float, loss_weight: float) -> float:
    """Preserve decimal input ratios, including ratios greater than one."""
    _validate_number("cost_weight", cost_weight)
    _validate_number("loss_weight", loss_weight)
    if loss_weight <= 0 or cost_weight < 0:
        raise ValueError("Expected loss_weight > 0 and cost_weight >= 0")
    # Convert once after division so e.g. 0.3 / 0.1 and 3 / 1 agree.
    try:
        ratio = float(Fraction(str(cost_weight)) / Fraction(str(loss_weight)))
    except OverflowError as error:
        raise ValueError("Cost-loss ratio is too large") from error
    if cost_weight and ratio == 0:
        raise ValueError("Cost-loss ratio is too small")
    return ratio


def audience_configs(policy, zone_id, crop):
    """Apply zone overrides only to the selected audience and crop stage."""
    if zone_id not in policy["zones"]:
        raise ValueError(f"Unknown cost-loss zone: {zone_id}")
    zone = policy["zones"][zone_id]
    name, stage = crop["crop"], crop["stage"]
    farmer = zone.get("farmer", {}).get(name, {}).get(stage, crop)
    labels = {
        "farmer": f"{name} ({stage})",
        "shelter": "Shelter Pre-Positioning",
        "volunteer": "Volunteer Stock Move",
    }
    configs = []
    for audience, label in labels.items():
        weights = farmer if audience == "farmer" else zone.get(audience, policy["defaults"][audience])
        try:
            config = AudienceConfig(audience, label, weights["cost_weight"], weights["loss_weight"])
        except (KeyError, TypeError) as error:
            raise ValueError(f"Incomplete weights for {zone_id}/{audience}") from error
        configs.append(config)
    return configs


def evaluate_cost_loss(p_event: float, config: AudienceConfig) -> CostLossDecision:
    """Compare at full precision before formatting anything for display."""
    _validate_number("p_event", p_event)
    if not 0 <= p_event <= 1:
        raise ValueError("p_event must be between 0 and 1")
    cutoff = threshold_ratio(config.cost_weight, config.loss_weight)
    should_alert = p_event > cutoff
    shown_p, shown_cutoff = f"{p_event:.1%}", f"{cutoff:.1%}"
    if shown_p == shown_cutoff and p_event != cutoff:
        # Keep the strict comparison visible when one decimal place would hide it.
        shown_p, shown_cutoff = f"{p_event:.4%}", f"{cutoff:.4%}"
    comparison = "is above" if should_alert else "is not above"
    return CostLossDecision(
        audience=config.audience, label=config.label, p_event=p_event,
        cost_weight=config.cost_weight, loss_weight=config.loss_weight,
        threshold=cutoff, should_alert=should_alert,
        reason=f"Heuristic score {shown_p} {comparison} the {shown_cutoff} cutoff (C/L).",
    )

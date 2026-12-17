"""Cost-loss decision threshold logic (act when p > C / L)."""

from dataclasses import dataclass

from .models import AudienceConfig


@dataclass(frozen=True)
class CostLossDecision:
    """Result of comparing event probability p against an audience's C/L threshold."""

    audience: str
    label: str
    p_event: float
    threshold: float
    should_alert: bool
    reason: str


def threshold_ratio(cost_weight: float, loss_weight: float) -> float:
    """Compute C / L clamped to [0.0, 1.0]."""
    if loss_weight <= 0:
        raise ValueError("loss_weight must be positive")
    if cost_weight < 0:
        raise ValueError("cost_weight cannot be negative")
    return round(min(1.0, cost_weight / loss_weight), 3)


def evaluate_cost_loss(p_event: float, config: AudienceConfig) -> CostLossDecision:
    """Decide whether an audience should receive an alert for event probability p_event."""
    cutoff = threshold_ratio(config.cost_weight, config.loss_weight)
    should_alert = p_event > cutoff
    comparison = ">" if should_alert else "<="
    return CostLossDecision(
        audience=config.audience,
        label=config.label,
        p_event=p_event,
        threshold=cutoff,
        should_alert=should_alert,
        reason=f"p={p_event:.2f} {comparison} C/L={cutoff:.3f}",
    )

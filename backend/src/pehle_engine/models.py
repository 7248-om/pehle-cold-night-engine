"""Data structures for forecasts, crop rules, and decision outputs."""

from dataclasses import dataclass, field
from typing import Literal

RiskLevel = Literal["LOW", "WATCH", "HIGH"]
AudienceType = Literal["farmer", "shelter", "volunteer"]


@dataclass(frozen=True)
class HourlyForecast:
    """Single hourly forecast observation from one weather model."""

    hour: str
    temp_2m_c: float
    dew_point_c: float
    cloud_cover_pct: float
    wind_speed_kmh: float
    interpolated: bool = False


@dataclass(frozen=True)
class CropRule:
    """Crop sensitivity rule; unsourced thresholds must be flagged as placeholders."""

    crop: str
    stage: str
    damage_threshold_c: float
    source: str
    cost_weight: float
    loss_weight: float
    action_templates: tuple[str, ...] = field(default_factory=tuple)
    is_demo_placeholder: bool = True
    evidence: str = ""
    minimum_exposure_hours: int | None = None


@dataclass(frozen=True)
class AudienceConfig:
    """Audience-specific cost (C) and loss (L) weights for decision thresholds."""

    audience: AudienceType
    label: str
    cost_weight: float
    loss_weight: float


@dataclass(frozen=True)
class HourlyRisk:
    hour: str
    temp_2m_c: float
    cooling_c: float
    effective_c: float
    margin_c: float
    exposure_hours: int
    meets_rule: bool
    risk_level: RiskLevel
    reason: str


@dataclass(frozen=True)
class RiskAssessment:
    """Explainable cold-night risk summary with uncertainty band and sensitivity note."""

    risk_level: RiskLevel
    effective_min_c: float
    margin_c: float
    uncertainty_band_c: tuple[float, float]
    p_event: float
    uncertainty_source: str
    strong_disagreement: bool
    sensitivity_note: str
    hourly: dict[str, list[HourlyRisk]]
    air_min_c: float
    air_min_hour: str
    worst_hour: str
    worst_model: str
    worst_effective_c: float
    minimum_exposure_hours: int
    reason: str


@dataclass(frozen=True)
class ActionProfile:
    action: str
    effectiveness_pm: int
    lead_h: int
    buffer_h: int
    min_run_h: int
    rate_l_per_h: int
    stop_rule_note: str
    source: str


@dataclass(frozen=True)
class Field:
    field_id: str
    farm_id: str
    crop: str
    stage: str
    position: str
    depression: float
    area_acres: float
    value_inr: int
    allowed_actions: tuple[str, ...]
    action_costs: dict
    placeholder: bool


@dataclass(frozen=True)
class ResourceInventory:
    crew_hours: int
    pump_hours: int


@dataclass(frozen=True)
class FrostWindow:
    first: int
    last: int  # Inclusive hourly sample


@dataclass(frozen=True)
class RunSchedule:
    start: int
    stop: int  # Exclusive

    @property
    def hours(self):
        return self.stop - self.start


@dataclass(frozen=True)
class ActionOption:
    field_id: str
    action: str
    crew_h: int
    pump_h: int
    benefit_inr: int
    score_pm: int


@dataclass(frozen=True)
class TriageChoice(ActionOption):
    why: str


@dataclass(frozen=True)
class TriagePlan:
    chosen: tuple[TriageChoice, ...]
    skipped: tuple[dict, ...]
    total_benefit_inr: int
    combinations_checked: int

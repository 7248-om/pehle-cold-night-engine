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
class RiskAssessment:
    """Explainable cold-night risk summary with uncertainty band and sensitivity note."""

    risk_level: RiskLevel
    effective_min_c: float
    margin_c: float
    uncertainty_band_c: tuple[float, float]
    p_event: float
    uncertainty_source: str
    sensitivity_note: str

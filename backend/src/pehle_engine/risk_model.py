"""Transparent rule-based radiative frost and cold-night risk scoring."""

from .models import HourlyForecast, RiskAssessment, RiskLevel

# Documented fallback half-width (deg C) when only a single forecast model is available.
SINGLE_MODEL_FALLBACK_HALF_BAND_C = 1.5


def compute_radiative_adjustment(forecast: HourlyForecast) -> float:
    """Estimate leaf/ground cooling below 2m air temperature under radiative conditions.

    Clear skies, low wind speed, and a small dew-point spread increase radiative cooling.
    """
    clear_sky = max(0.0, (100.0 - forecast.cloud_cover_pct) / 100.0)
    low_wind = max(0.0, min(1.0, (12.0 - forecast.wind_speed_kmh) / 12.0))
    dew_gap = max(0.0, forecast.temp_2m_c - forecast.dew_point_c)
    small_dew_gap = max(0.0, min(1.0, (4.0 - dew_gap) / 4.0))

    radiative_factor = 0.5 * clear_sky + 0.35 * low_wind + 0.15 * small_dew_gap
    return round(1.8 * radiative_factor, 2)


def _classify_risk(margin_c: float, band_width_c: float) -> RiskLevel:
    if margin_c <= 0.0:
        return "HIGH"
    if margin_c <= 1.5 or band_width_c >= 2.5:
        return "WATCH"
    return "LOW"


def _build_sensitivity_note(worst_hour: HourlyForecast, risk_level: RiskLevel) -> str:
    if risk_level == "LOW":
        return "If skies clear and wind drops below 5 km/h after midnight, risk rises to Watch."
    return (
        f"Around {worst_hour.hour}, if wind rises above 10 km/h or cloud cover exceeds 50%, "
        "radiative cooling weakens and risk drops."
    )


def assess_night_risk(
    model_forecasts: dict[str, list[HourlyForecast]],
    damage_threshold_c: float,
) -> RiskAssessment:
    """Score a cold night across one or more forecast models against a damage threshold."""
    if not model_forecasts:
        raise ValueError("model_forecasts must contain at least one model series")

    model_effective_mins: list[float] = []
    worst_hour: HourlyForecast | None = None
    worst_effective_min = float("inf")

    for series in model_forecasts.values():
        if not series:
            continue
        series_min = float("inf")
        for hour_point in series:
            effective_temp = hour_point.temp_2m_c - compute_radiative_adjustment(hour_point)
            if effective_temp < series_min:
                series_min = effective_temp
            if effective_temp < worst_effective_min:
                worst_effective_min = effective_temp
                worst_hour = hour_point
        if series_min < float("inf"):
            model_effective_mins.append(round(series_min, 2))

    if not model_effective_mins or worst_hour is None:
        raise ValueError("model_forecasts contained no hourly data points")

    mean_effective_min = round(sum(model_effective_mins) / len(model_effective_mins), 2)

    if len(model_effective_mins) > 1:
        band_low = min(model_effective_mins)
        band_high = max(model_effective_mins)
        uncertainty_source = f"multi-model spread ({len(model_effective_mins)} models)"
        breaching = sum(1 for value in model_effective_mins if value <= damage_threshold_c)
        p_event = round(breaching / len(model_effective_mins), 2)
    else:
        only_val = model_effective_mins[0]
        band_low = round(only_val - SINGLE_MODEL_FALLBACK_HALF_BAND_C, 2)
        band_high = round(only_val + SINGLE_MODEL_FALLBACK_HALF_BAND_C, 2)
        uncertainty_source = "documented single-model widening assumption"
        if only_val <= damage_threshold_c:
            p_event = 0.75
        elif only_val <= damage_threshold_c + SINGLE_MODEL_FALLBACK_HALF_BAND_C:
            p_event = 0.35
        else:
            p_event = 0.05

    margin_c = round(mean_effective_min - damage_threshold_c, 2)
    band_width_c = round(band_high - band_low, 2)
    risk_level = _classify_risk(margin_c, band_width_c)

    return RiskAssessment(
        risk_level=risk_level,
        effective_min_c=mean_effective_min,
        margin_c=margin_c,
        uncertainty_band_c=(band_low, band_high),
        p_event=p_event,
        uncertainty_source=uncertainty_source,
        sensitivity_note=_build_sensitivity_note(worst_hour, risk_level),
    )

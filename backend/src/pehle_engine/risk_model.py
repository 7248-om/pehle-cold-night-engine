"""Transparent rule-based radiative frost and cold-night risk scoring."""

from datetime import datetime, timedelta
from math import isfinite

from .models import HourlyForecast, HourlyRisk, RiskAssessment, RiskLevel

# Documented fallback half-width (deg C) when only a single forecast model is available.
SINGLE_MODEL_FALLBACK_HALF_BAND_C = 1.5
DISAGREEMENT_C = 2.5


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


def _band(values):
    """Use the observed range when possible. A synthetic band is never dissent."""
    if len(values) == 1:
        half = SINGLE_MODEL_FALLBACK_HALF_BAND_C
        return ((round(values[0] - half, 2), round(values[0] + half, 2)),
                f"single-model assumption (±{half:g}°C)", False)
    low, high = min(values), max(values)
    return ((low, high), f"multi-model spread ({len(values)} models)",
            round(high - low, 2) >= DISAGREEMENT_C)


def _classify_risk(margin_c: float, disagreement: bool = False) -> RiskLevel:
    if disagreement:
        return "WATCH"
    if margin_c <= 0.0:
        return "HIGH"
    if margin_c <= 1.5:
        return "WATCH"
    return "LOW"


def _score_series(series, threshold, duration):
    rows = []
    previous = None
    elapsed = 0
    for point in series:
        if not all(isfinite(x) for x in (point.temp_2m_c, point.dew_point_c,
                                         point.cloud_cover_pct, point.wind_speed_kmh)):
            raise ValueError("Forecast values must be finite")
        cooling = compute_radiative_adjustment(point)
        effective = round(point.temp_2m_c - cooling, 2)
        margin = round(effective - threshold, 2)
        # Point samples only establish elapsed time between consecutive readings.
        if duration:
            timestamp = datetime.fromisoformat(point.hour)
            if timestamp.utcoffset() is None:
                raise ValueError("Exposure checks require dated hours with offsets")
            if previous and timestamp <= previous:
                raise ValueError("Exposure hours must be strictly increasing")
            consecutive = previous and timestamp - previous == timedelta(hours=1)
            if consecutive and rows[-1].margin_c <= 0 and margin <= 0:
                elapsed += 1
            else:
                elapsed = 0
            previous = timestamp
        meets = margin <= 0 and elapsed >= duration
        level = _classify_risk(margin)
        if level == "HIGH" and not meets:
            level = "WATCH"
        reason = (
            f"Cloud {point.cloud_cover_pct:g}%, wind {point.wind_speed_kmh:g} km/h, "
            f"dew-point gap {point.temp_2m_c - point.dew_point_c:.1f}°C. "
            f"Estimated cooling {cooling:.2f}°C gives {effective:.2f}°C "
            f"({margin:+.2f}°C relative to the crop boundary)."
        )
        if duration:
            reason += f" Consecutive exposure {elapsed}/{duration} hours."
        rows.append(HourlyRisk(point.hour, point.temp_2m_c, cooling, effective,
                               margin, elapsed, meets, level, reason))
    return rows


def _likelihood(hits, count, margin):
    if count > 1:
        return hits / count
    if hits:
        return 0.75
    return 0.35 if margin <= SINGLE_MODEL_FALLBACK_HALF_BAND_C else 0.05


def assess_night_risk(
    model_forecasts: dict[str, list[HourlyForecast]],
    damage_threshold_c: float,
    minimum_exposure_hours: int = 0,
) -> RiskAssessment:
    """Compare model minima, counting exposure separately within each model."""
    if not model_forecasts or not all(model_forecasts.values()):
        raise ValueError("Every model needs at least one forecast")
    if not isfinite(damage_threshold_c) or minimum_exposure_hours < 0:
        raise ValueError("Invalid crop boundary or duration")
    hourly = {model: _score_series(series, damage_threshold_c, minimum_exposure_hours)
              for model, series in model_forecasts.items()}
    minima = {model: min(rows, key=lambda row: row.effective_c)
              for model, rows in hourly.items()}
    worst_model = min(minima, key=lambda model: minima[model].effective_c)
    worst = minima[worst_model]
    air = min((row for rows in hourly.values() for row in rows), key=lambda r: r.temp_2m_c)
    count = len(hourly)
    hits = sum(any(row.meets_rule for row in rows) for rows in hourly.values())
    values = [row.effective_c for row in minima.values()]
    mean = round(sum(values) / count, 2)
    margin = round(mean - damage_threshold_c, 2)
    (low, high), source, disagreement = _band(values)
    width = round(high - low, 2)
    level = _classify_risk(margin, disagreement)
    reason = (f"Mean minimum margin {margin:+.2f}°C. Band width {width:.2f}°C. "
              f"{hits}/{count} models meet the crop rule.")
    likelihood = _likelihood(hits, count, margin)
    if minimum_exposure_hours:
        reason += f" Required exposure: {minimum_exposure_hours} consecutive hours."
        if not hits:
            likelihood = 0.0
        if not hits and worst.margin_c <= 0:
            level = "WATCH"
            reason += " Sustained exposure is unconfirmed."
    if disagreement:
        reason += f" WATCH because model minima differ by at least {DISAGREEMENT_C:g}°C."
        note = (f"LOW requires a spread below {DISAGREEMENT_C:g}°C and a mean adjusted "
                f"minimum above {damage_threshold_c + 1.5:g}°C.")
    elif level == "LOW":
        note = "Already LOW. No lower risk level."
    else:
        note = (f"If every adjusted minimum rises above {damage_threshold_c + 1.5:g}°C "
                f"and model spread stays below {DISAGREEMENT_C:g}°C, the rating becomes LOW.")
    return RiskAssessment(
        risk_level=level, effective_min_c=mean, margin_c=margin,
        uncertainty_band_c=(low, high), p_event=likelihood,
        uncertainty_source=source, strong_disagreement=disagreement, hourly=hourly, air_min_c=air.temp_2m_c,
        air_min_hour=air.hour, worst_hour=worst.hour, worst_model=worst_model,
        worst_effective_c=worst.effective_c, minimum_exposure_hours=minimum_exposure_hours,
        reason=reason,
        sensitivity_note=note,
    )


def assess_zone_exposure(model_forecasts, threshold_c):
    """Demo planning signal from unadjusted 2 m air temperatures only."""
    if not isfinite(threshold_c):
        raise ValueError("Invalid zone boundary")
    minima = {name: min(row.temp_2m_c for row in series)
              for name, series in model_forecasts.items()}
    hits = sum(value <= threshold_c for value in minima.values())
    count = len(minima)
    band, source, disagreement = _band(list(minima.values()))
    reason = f"{hits}/{count} models reach {threshold_c:g}°C or lower at 2 m."
    if disagreement:
        reason += f" WATCH because air minima differ by at least {DISAGREEMENT_C:g}°C."
    return {
        "uncertainty_band_c": band,
        "uncertainty_source": source,
        "strong_disagreement": disagreement,
        "risk_level": _classify_risk(sum(minima.values()) / count - threshold_c, disagreement),
        "is_demo_placeholder": True,
        "threshold_c": threshold_c,
        "air_minima_c": minima,
        "p_event": _likelihood(hits, count, min(minima.values()) - threshold_c),
        "reason": reason,
    }

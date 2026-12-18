from datetime import timedelta
from .models import HourlyForecast, FrostWindow, RunSchedule
from .risk_model import compute_radiative_adjustment
from .timing import timestamp


def interpolate_hourly(series):
    out = []
    for a, b in zip(series, series[1:]):
        start = timestamp(a.hour)
        hours = (timestamp(b.hour) - start).total_seconds() / 3600
        if hours <= 0 or not hours.is_integer() or hours > 24:
            raise ValueError("Expected increasing whole hours within one day")
        out.append(a)
        for i in range(1, int(hours)):
            def value(key):
                x, y = getattr(a, key), getattr(b, key)
                return round(x + (y - x) * i / hours, 2)
            out.append(HourlyForecast((start + timedelta(hours=i)).isoformat(),
                                      value("temp_2m_c"), value("dew_point_c"),
                                      value("cloud_cover_pct"), value("wind_speed_kmh"), True))
    return out + series[-1:]


def field_temperature(hour, field, pooling):
    calm = max(0, 1 - hour.wind_speed_kmh / pooling["w0_kmh"])
    clear = 1 - hour.cloud_cover_pct / 100
    pool = pooling["d_max_c"] * field.depression * calm * clear
    rad = compute_radiative_adjustment(hour)
    return dict(air_c=hour.temp_2m_c, radiative_c=rad, pooling_c=round(pool, 2),
                field_c=round(hour.temp_2m_c - rad - pool, 2))


def frost_windows(hours, temps, t_crit, margin=0, min_exposure_h=1):
    margins = margin if isinstance(margin, list) else [margin] * len(hours)
    groups = []
    for h, temp, extra in zip(hours, temps, margins, strict=True):
        if temp <= t_crit + extra:
            if not groups or groups[-1][-1] + 1 != h:
                groups.append([])
            groups[-1].append(h)
    windows = []
    for group in groups:
        if len(group) < min_exposure_h:
            continue
        first = group[0]
        if windows and first == windows[-1].last + 2:
            first = windows.pop().first
        windows.append(FrostWindow(first, group[-1]))
    return windows


def run_schedule(window, profile, night):
    low, high = night
    if high - low < profile.min_run_h:
        raise ValueError("Night shorter than minimum run")
    start = max(low, window.first - profile.lead_h)
    stop = min(high, max(start + profile.min_run_h, window.last + 1 + profile.buffer_h))
    return RunSchedule(min(start, stop - profile.min_run_h), stop)


def agreement(curves, hours, threshold, exposure, conservative):
    margins = [max(.5, (max(col) - min(col)) / 2) if conservative else 0
               for col in zip(*curves, strict=True)]
    hits = sum(bool(frost_windows(hours, curve, threshold, margins, exposure)) for curve in curves)
    return margins, round(1000 * hits / len(curves)), f"{hits} of {len(curves)} models"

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

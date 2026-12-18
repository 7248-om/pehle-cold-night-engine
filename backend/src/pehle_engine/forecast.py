"""Open-Meteo hourly data for the Khandauli overnight window."""

from datetime import datetime, timedelta
from math import isfinite
from urllib.parse import urlencode
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
ZONE = "agra-khandauli-01"
MODELS = ("gfs_global", "icon_global")
FIELDS = {
    "temperature_2m": ("temp_2m_c", "°C"),
    "dew_point_2m": ("dew_point_c", "°C"),
    "cloud_cover": ("cloud_cover_pct", "%"),
    "wind_speed_10m": ("wind_speed_kmh", "km/h"),
}


def night_hours(now: datetime) -> list[datetime]:
    local = now.astimezone(IST)
    if local.hour < 6:
        local -= timedelta(days=1)
    start = local.replace(hour=21, minute=0, second=0, microsecond=0)
    return [start + timedelta(hours=i) for i in range(9)]


def forecast_url(base, hours, lat=27.32, lon=78.08):
    return base + "?" + urlencode({
        "latitude": lat, "longitude": lon, "hourly": ",".join(FIELDS),
        "models": ",".join(MODELS), "timezone": IST.key,
        "start_hour": hours[0].isoformat(timespec="minutes")[:16],
        "end_hour": hours[-1].isoformat(timespec="minutes")[:16],
    }, safe=",:")


def convert(value, unit, target):
    if type(value) not in (int, float) or not isfinite(value):
        raise ValueError("Missing or non-numeric weather value")
    if target == "°C" and unit == "°F":
        value = (value - 32) * 5 / 9
    elif target == "km/h" and unit in ("m/s", "mph", "kn"):
        value *= {"m/s": 3.6, "mph": 1.609344, "kn": 1.852}[unit]
    elif unit != target:
        raise ValueError("Unexpected weather unit")
    if target == "%" and not 0 <= value <= 100:
        raise ValueError("Cloud cover out of range")
    if target == "km/h" and (value < 0 or not isfinite(value)):
        raise ValueError("Invalid wind speed")
    return round(value, 3)


def normalize(raw, hours, fetched_at, url):
    if raw["timezone"] != IST.key or raw["utc_offset_seconds"] != 19800:
        raise ValueError("Unexpected timezone")
    hourly, units = raw["hourly"], raw["hourly_units"]
    if hourly["time"] != [hour.strftime("%Y-%m-%dT%H:%M") for hour in hours]:
        raise ValueError("Missing, duplicate or out-of-order forecast hours")
    models = {}
    for model in MODELS:
        rows = [{"hour": hour.isoformat()} for hour in hours]
        for variable, (field, target) in FIELDS.items():
            key = f"{variable}_{model}"
            values = hourly[key]
            if not isinstance(values, list) or len(values) != len(rows):
                raise ValueError(f"Incomplete series for {key}")
            for row, value in zip(rows, values):
                row[field] = convert(value, units[key], target)
        models[model] = rows
    return {
        "zone_id": ZONE, "zone_name": "Khandauli, Agra, Uttar Pradesh",
        "lat": 27.32, "lon": 78.08, "timezone": IST.key,
        "source": "Open-Meteo", "data_type": "forecast", "request_url": url,
        "fetched_at": fetched_at, "issued_at": None,
        "issue_time_note": "Model issue times were not supplied in the forecast response.",
        "units": dict(FIELDS.values()), "models": models,
    }

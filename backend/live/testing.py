"""Test-only helpers. The local server uses them only when PEHLE_LIVE_FAKE_FORECAST is set."""

import json
from datetime import datetime, timedelta
from urllib.parse import parse_qs, urlsplit

from pehle_engine.forecast import FIELDS, MODELS


def fake_fetcher(kind="cold"):
    """Answer like Open-Meteo for the requested hours with a synthetic night (cold or mild)."""
    def fetch(url):
        query = {k: v[0] for k, v in parse_qs(urlsplit(url).query).items()}
        if kind == "down":
            raise OSError("Simulated provider outage")
        start = datetime.fromisoformat(query["start_hour"])
        hours = [(start + timedelta(hours=i)).strftime("%Y-%m-%dT%H:%M") for i in range(9)]
        temps = [7, 6, 5, 4, 3, 2.2, 1.6, 1.2, 1.0] if kind == "cold" else [14, 13, 12.5, 12, 11.5, 11, 10.5, 10, 10]
        hourly, units = {"time": hours}, {}
        for model in MODELS:
            for variable, (_, unit) in FIELDS.items():
                key = f"{variable}_{model}"
                units[key] = unit
                hourly[key] = {"temperature_2m": temps, "dew_point_2m": [t - 4 for t in temps],
                               "cloud_cover": [0] * 9, "wind_speed_10m": [3] * 9}[variable]
        return {"timezone": "Asia/Kolkata", "utc_offset_seconds": 19800, "hourly": hourly,
                "hourly_units": units}
    fetch.synthetic = True
    return fetch

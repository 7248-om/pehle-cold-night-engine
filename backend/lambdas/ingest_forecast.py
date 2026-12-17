"""Fetch a forecast or replay the checked-in Khandauli capture."""

import json
import os
from datetime import datetime, timedelta, timezone
from http.client import HTTPException
from pathlib import Path
from urllib.request import urlopen

from pehle_engine.forecast import IST, ZONE, forecast_url, night_hours, normalize

DATA = Path(__file__).resolve().parents[1] / "data"
BASE = "https://api.open-meteo.com/v1/forecast"
INVALID = (KeyError, TypeError, ValueError, OverflowError, OSError, HTTPException)
# Best effort only. A cold Lambda starts with just the packaged replay.
_last_good = None


def fetch(url):
    with urlopen(url, timeout=5) as response:
        return json.load(response)


def packaged(hours):
    metadata = json.loads((DATA / "khandauli.forecast.json").read_text(encoding="utf-8"))
    raw = json.loads((DATA / "khandauli.raw.json").read_text(encoding="utf-8"))
    snapshot = normalize(raw, hours, metadata["fetched_at"], metadata["request_url"])
    snapshot["raw_file"] = "khandauli.raw.json"
    return snapshot


def result(snapshot, mode, now, warning=None):
    fetched = datetime.fromisoformat(snapshot["fetched_at"])
    age = now - fetched
    if age < timedelta(0) or age >= timedelta(hours=24):
        raise ValueError("Capture outside usable age range")
    stale = age >= timedelta(hours=12)
    warnings = [warning] if warning else []
    if stale:
        warnings.append("STALE_FORECAST")
    return {
        "status": "ok", "mode": mode, "zone_id": ZONE, "as_of": now.isoformat(),
        "age_minutes": int(age.total_seconds() // 60), "stale": stale,
        "warnings": warnings, "snapshot": snapshot,
    }


def handler(event, _context=None, *, replay_snapshot=None):
    global _last_good
    if event.get("zone_id", ZONE) != ZONE:
        raise ValueError("Unsupported forecast zone")
    # Only the local storage adapter supplies this keyword. Never fetch live data during replay.
    if replay_snapshot is not None:
        if replay_snapshot.get("zone_id") != ZONE or replay_snapshot.get("simulated") is not True:
            raise ValueError("Expected the synthetic Khandauli forecast")
        clock = datetime.fromisoformat(event["as_of"])
        if clock.utcoffset() is None:
            raise ValueError("Replay clock requires a UTC offset")
        return result(replay_snapshot, "replay", clock.astimezone(IST))
    mode = os.getenv("FORECAST_SOURCE_MODE", "snapshot")
    if event.get("source") == "aws.scheduler" or event.get("trigger") == "schedule":
        if mode != "live" or event.get("as_of") or os.getenv("REPLAY_CLOCK_ISO") or os.getenv("ENABLE_NIGHTLY_CHECK", "false").lower() != "true":
            return {
                "status": "skipped",
                "statusCode": 409,
                "zone_id": ZONE,
                "error": {
                    "code": "SCHEDULE_DISABLED_DURING_REPLAY",
                    "retryable": False,
                    "message": "Scheduled ingestion is disabled during replay.",
                },
            }
    if mode == "snapshot":
        clock = event.get("as_of") or os.getenv("REPLAY_CLOCK_ISO") or "2026-12-17T21:00:00+05:30"
        now = datetime.fromisoformat(clock)
        if now.utcoffset() is None:
            raise ValueError("Replay clock requires a UTC offset")
        now = now.astimezone(IST)
        warning = None
    elif mode == "live":
        now = datetime.now(IST)
        hours = night_hours(now)
        url = forecast_url(os.getenv("OPEN_METEO_BASE_URL") or BASE, hours)
        try:
            raw = fetch(url)
            snapshot = normalize(raw, hours, now.astimezone(timezone.utc).isoformat(), url)
            _last_good = (hours[0], raw, snapshot["fetched_at"], url)
            return result(snapshot, mode, now)
        except INVALID as error:
            warning = "FETCH_FAILED" if isinstance(error, (OSError, HTTPException)) else "INVALID_FORECAST"
        if _last_good and _last_good[0] == hours[0]:
            _, raw, timestamp, url = _last_good
            try:
                return result(normalize(raw, hours, timestamp, url), "cache", now, warning)
            except INVALID:
                pass
    else:
        raise ValueError("Expected snapshot or live mode")

    try:
        return result(packaged(night_hours(now)), "snapshot", now, warning)
    except INVALID:
        return {
            "status": "error", "statusCode": 503, "zone_id": ZONE, "as_of": now.isoformat(),
            "warnings": [warning] if warning else [],
            "error": {"code": "FORECAST_UNAVAILABLE", "retryable": True,
                      "message": "No usable forecast for this night."},
        }

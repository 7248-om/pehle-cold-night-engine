"""Lambda handler: ingest forecast from Open-Meteo or stored S3 snapshot."""

import json
import os
from pathlib import Path
from typing import Any


def handler(event: dict[str, Any], _context: Any = None) -> dict[str, Any]:
    """Fetch forecast data for a zone, falling back to snapshot mode for demos."""
    mode = os.getenv("FORECAST_SOURCE_MODE", "snapshot")
    zone_id = event.get("zone_id", "agra-khandauli-01")

    if mode == "snapshot":
        snapshot_path = (
            Path(__file__).resolve().parent.parent
            / "data"
            / "khandauli.forecast.json"
        )
        snapshot = json.loads(snapshot_path.read_text(encoding="utf-8"))
        if zone_id != snapshot["zone_id"]:
            raise ValueError(f"No snapshot for zone {zone_id}")
        return {"status": "ok", "mode": "snapshot", "zone_id": zone_id, "snapshot": snapshot}

    raise NotImplementedError("Live Open-Meteo + S3 snapshot persistence to be wired during Day 2")

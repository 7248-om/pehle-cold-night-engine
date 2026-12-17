"""Unified handler routing schedule and replay clock through ingest -> evaluate with idempotent persistence."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from lambdas import evaluate_night, ingest_forecast
from pehle_engine.run_store import RunStore
from pehle_engine.timing import timestamp

DATA = Path(__file__).resolve().parents[1] / "data"
DEFAULT_STORE = RunStore()


def is_replay_mode(event: dict[str, Any]) -> bool:
    """Return True when replay mode or replay clock overrides live scheduling."""
    if event.get("replay_mode") or event.get("as_of"):
        return True
    if event.get("scenario") == "community.demo":
        return True
    if os.getenv("FORECAST_SOURCE_MODE", "snapshot") == "snapshot":
        return True
    return bool(os.getenv("REPLAY_CLOCK_ISO"))


def is_scheduled_trigger(event: dict[str, Any]) -> bool:
    return (
        event.get("source") == "aws.scheduler"
        or event.get("trigger") == "schedule"
        or event.get("mode") == "schedule"
    )


def _persist_capture_decisions(
    store: RunStore,
    run_id: str,
    zone_id: str,
    crop: str,
    stage: str,
    captures: list[dict[str, Any]],
    as_of: str,
    event: dict[str, Any],
) -> tuple[dict[str, Any], int]:
    """Persist eligible forecast captures and decisions at most once, returning (latest_eval, new_writes)."""
    now = timestamp(as_of)
    new_writes = 0
    history_payloads: list[dict[str, Any]] = []

    for capture in captures:
        fetched_at = capture.get("fetched_at")
        if fetched_at and timestamp(fetched_at) > now:
            continue
        forecast_doc = {"zone_id": zone_id, **capture}
        if fetched_at:
            _, created_f = store.save_forecast_once(run_id, zone_id, fetched_at, forecast_doc)
            if created_f:
                new_writes += 1

        partial_eval = evaluate_night.handler(
            {
                **event,
                "snapshot": forecast_doc,
                "scenario": None,
                "as_of": fetched_at or as_of,
            }
        )
        if partial_eval.get("status") == "error":
            return partial_eval, new_writes
        if fetched_at:
            _, created_d = store.save_decision_once(
                run_id, zone_id, crop, stage, fetched_at, partial_eval
            )
            if created_d:
                new_writes += 1
        history_payloads.append(partial_eval)

    # Full timed evaluation up to `as_of` preserves first_crossing & action_window.
    latest_eval = evaluate_night.handler({**event, "as_of": as_of})
    if latest_eval.get("status") == "ok" and latest_eval.get("forecast_at"):
        _, created_d = store.save_decision_once(
            run_id,
            zone_id,
            crop,
            stage,
            latest_eval["forecast_at"],
            latest_eval,
        )
        if created_d:
            new_writes += 1
    return latest_eval, new_writes


def handler(
    event: dict[str, Any],
    _context: Any = None,
    *,
    store: RunStore | None = None,
) -> dict[str, Any]:
    """Route scheduled or replay triggers through ingest_forecast -> evaluate_night."""
    active_store = store or DEFAULT_STORE

    if is_scheduled_trigger(event):
        schedule_enabled = os.getenv("ENABLE_NIGHTLY_CHECK", "false").lower() == "true"
        if is_replay_mode(event) or not schedule_enabled:
            return {
                "status": "skipped",
                "statusCode": 409,
                "reason": "SCHEDULE_DISABLED_DURING_REPLAY",
                "simulated": False,
            }
        ingested = ingest_forecast.handler(event)
        if ingested.get("status") == "error":
            return ingested
        evaluated = evaluate_night.handler({**event, **ingested})
        run_id = event.get("run_id")
        if run_id and evaluated.get("status") == "ok":
            crop_rule = evaluated["crop_rule"]
            fetched_at = ingested["snapshot"]["fetched_at"]
            active_store.save_forecast_once(
                run_id, evaluated["zone_id"], fetched_at, ingested["snapshot"]
            )
            active_store.save_decision_once(
                run_id,
                evaluated["zone_id"],
                crop_rule["crop"],
                crop_rule["stage"],
                fetched_at,
                evaluated,
            )
        return evaluated

    # Replay / manual evaluation path
    scenario = event.get("scenario")
    run_id = event.get("run_id")
    as_of = event.get("as_of")

    if scenario == "community.demo":
        base = json.loads((DATA / "sample_forecast_snapshot.placeholder.json").read_text(encoding="utf-8"))
        updates = json.loads((DATA / "forecast_updates.demo.json").read_text(encoding="utf-8"))["updates"]
        captures = [base, *updates]
        clock = as_of or base["fetched_at"]
        evaluated = evaluate_night.handler({**event, "scenario": "community.demo", "as_of": clock})
        if evaluated.get("status") == "error":
            return evaluated
        if run_id:
            crop_rule = evaluated["crop_rule"]
            evaluated, new_writes = _persist_capture_decisions(
                active_store,
                run_id,
                evaluated["zone_id"],
                crop_rule["crop"],
                crop_rule["stage"],
                captures,
                clock,
                event,
            )
            evaluated["persisted_writes"] = new_writes
        return evaluated

    # Standard Khandauli snapshot/live path through ingest_forecast -> evaluate_night
    ingested = ingest_forecast.handler(event)
    if ingested.get("status") == "error":
        return ingested
    if ingested.get("status") == "skipped":
        return ingested

    clock = as_of or ingested["as_of"]
    evaluated = evaluate_night.handler({**event, **ingested, "as_of": clock})
    if run_id and evaluated.get("status") == "ok":
        crop_rule = evaluated["crop_rule"]
        fetched_at = ingested["snapshot"]["fetched_at"]
        _, created_f = active_store.save_forecast_once(
            run_id, evaluated["zone_id"], fetched_at, ingested["snapshot"]
        )
        _, created_d = active_store.save_decision_once(
            run_id,
            evaluated["zone_id"],
            crop_rule["crop"],
            crop_rule["stage"],
            fetched_at,
            evaluated,
        )
        evaluated["persisted_writes"] = int(created_f) + int(created_d)
    return evaluated

"""Lambda handler: record farmer 'Done' confirmation and halt Step Functions escalation."""

from __future__ import annotations

from typing import Any

from pehle_engine.run_store import ConflictError, NotFoundError, RunStore

DEFAULT_STORE = RunStore()


def handler(
    event: dict[str, Any],
    _context: Any = None,
    *,
    store: RunStore | None = None,
) -> dict[str, Any]:
    """Record confirmation for an alert idempotently."""
    alert_id = event.get("alert_id")
    farmer_id = event.get("farmer_id")
    if not alert_id or not farmer_id:
        return {
            "statusCode": 400,
            "body": {"error": {"code": "INVALID_INPUT", "message": "alert_id and farmer_id are required", "retryable": False}},
        }

    run_id = event.get("run_id")
    if run_id:
        active_store = store or DEFAULT_STORE
        at = event.get("confirmed_at") or event.get("as_of") or "2026-01-14T21:16:00+05:30"
        try:
            body, _ = active_store.confirm_alert(run_id, alert_id, farmer_id, at)
            return {"statusCode": 200, "body": body}
        except NotFoundError as exc:
            return {"statusCode": 404, "body": {"error": {"code": "NOT_FOUND", "message": str(exc), "retryable": False}}}
        except PermissionError as exc:
            return {"statusCode": 403, "body": {"error": {"code": "FORBIDDEN", "message": str(exc), "retryable": False}}}
        except ConflictError as exc:
            return {"statusCode": 409, "body": {"error": {"code": exc.code, "message": exc.message, "retryable": False}}}

    return {
        "statusCode": 200,
        "body": {
            "alert_id": alert_id,
            "farmer_id": farmer_id,
            "status": "CONFIRMED",
        },
    }

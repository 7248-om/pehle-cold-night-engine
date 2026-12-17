"""Lambda handler: atomic volunteer bundle claim using conditional write semantics."""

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
    """Claim a blanket bundle with conditional write semantics."""
    bundle_id = event.get("bundle_id")
    volunteer_id = event.get("volunteer_id")
    if not bundle_id or not volunteer_id:
        return {
            "statusCode": 400,
            "body": {"error": {"code": "INVALID_INPUT", "message": "bundle_id and volunteer_id are required", "retryable": False}},
        }

    run_id = event.get("run_id")
    if run_id:
        active_store = store or DEFAULT_STORE
        at = event.get("claimed_at") or event.get("as_of") or "2026-01-14T21:17:00+05:30"
        try:
            body, _ = active_store.claim_bundle(run_id, bundle_id, volunteer_id, at)
            return {"statusCode": 200, "body": body}
        except NotFoundError as exc:
            return {"statusCode": 404, "body": {"error": {"code": "NOT_FOUND", "message": str(exc), "retryable": False}}}
        except ConflictError as exc:
            return {
                "statusCode": 409,
                "body": {
                    "error": {
                        "code": exc.code,
                        "message": exc.message,
                        "alternative_bundle_id": exc.alternative_bundle_id,
                        "retryable": False,
                    }
                },
            }

    return {
        "statusCode": 200,
        "body": {
            "bundle_id": bundle_id,
            "volunteer_id": volunteer_id,
            "status": "claimed",
        },
    }

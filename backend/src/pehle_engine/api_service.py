"""HTTP API router, validation, role-based access control, CORS, and contact redaction."""

from __future__ import annotations

import json
import logging
import os
import re
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from lambdas import preview as preview_lambda
from lambdas import run_cycle
from pehle_engine.run_store import ConflictError, NotFoundError, RunStore, strip_contact_details
from pehle_engine.hindi import demo_alert
from pehle_engine.timing import timestamp
from pehle_engine.presentation import decision_view

logger = logging.getLogger("pehle.api")

DEFAULT_ALLOWED_ORIGINS = ("http://localhost:5173", "http://127.0.0.1:5173")
VALID_ROLES = frozenset({"coordinator", "farmer", "volunteer"})

RUNS_ROUTE = re.compile(r"^/v1/runs$")
from .field_plan import read_plan
FIELD_PLAN_ROUTE = re.compile(r"^/v1/runs/([^/]+)/field-plan$")
DECISIONS_ROUTE = re.compile(r"^/v1/runs/([^/]+)/decisions$")
ALERT_ROUTE = re.compile(r"^/v1/runs/([^/]+)/alerts/([^/]+)$")
CONFIRM_ROUTE = re.compile(r"^/v1/runs/([^/]+)/alerts/([^/]+)/confirmation$")
DASHBOARD_ROUTE = re.compile(r"^/v1/runs/([^/]+)/dashboard$")
DISPATCH_ROUTE = re.compile(r"^/v1/runs/([^/]+)/dispatch$")
CLAIM_ROUTE = re.compile(r"^/v1/runs/([^/]+)/bundles/([^/]+)/claim$")
PREVIEW_ROUTE = re.compile(r"^/v1/preview$")


@dataclass(frozen=True)
class Caller:
    role: str
    actor_id: str


def allowed_origins() -> tuple[str, ...]:
    configured = os.getenv("ALLOWED_ORIGINS", "")
    if not configured.strip():
        return DEFAULT_ALLOWED_ORIGINS
    return tuple(origin.strip() for origin in configured.split(",") if origin.strip())


def cors_headers(headers: dict[str, str]) -> dict[str, str]:
    lowered = {k.lower(): v for k, v in headers.items()}
    origin = lowered.get("origin")
    base = {
        "content-type": "application/json",
        "cache-control": "no-store",
        "vary": "Origin",
        "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
        "access-control-allow-headers": "content-type,authorization,x-pehle-role,x-pehle-actor-id",
    }
    if origin and origin in allowed_origins():
        base["access-control-allow-origin"] = origin
    return base


def safe_log_payload(payload: dict[str, Any]) -> dict[str, Any]:
    """Produce a log-safe dictionary stripped of contact details."""
    return strip_contact_details(payload)


def _error(status: int, code: str, message: str, *, retryable: bool = False, extra: dict[str, Any] | None = None, headers: dict[str, str] | None = None) -> dict[str, Any]:
    body: dict[str, Any] = {
        "error": {
            "code": code,
            "message": message,
            "retryable": retryable,
            **(extra or {}),
        }
    }
    return {
        "statusCode": status,
        "headers": cors_headers(headers or {}),
        "body": json.dumps(strip_contact_details(body)),
    }


def _ok(status: int, payload: dict[str, Any], headers: dict[str, str] | None = None) -> dict[str, Any]:
    clean = strip_contact_details(payload)
    return {
        "statusCode": status,
        "headers": cors_headers(headers or {}),
        "body": json.dumps(clean),
    }


def extract_caller(event: dict[str, Any], headers: dict[str, str]) -> Caller | None:
    """Resolve caller role and actor_id from authorizer context or explicit role headers."""
    auth = (event.get("requestContext") or {}).get("authorizer") or {}
    claims = (auth.get("jwt") or {}).get("claims") or auth.get("lambda") or {}
    if claims:
        role = claims.get("role")
        actor_id = claims.get("actor_id") or claims.get("sub")
    else:
        # Fictional role selectors for the lightweight demo only.
        lowered = {k.lower(): v for k, v in headers.items()}
        role = lowered.get("x-pehle-role")
        actor_id = lowered.get("x-pehle-actor-id")

    if not role or not actor_id:
        return None
    return Caller(role=str(role).strip().lower(), actor_id=str(actor_id).strip())


def _parse_body(event: dict[str, Any]) -> dict[str, Any]:
    raw = event.get("body")
    if raw is None or raw == "":
        return {}
    if isinstance(raw, dict):
        return raw
    try:
        parsed = json.loads(raw)
    except (TypeError, json.JSONDecodeError) as exc:
        raise ValueError("Request body must be valid JSON") from exc
    if not isinstance(parsed, dict):
        raise ValueError("Request body must be a JSON object")
    return parsed


def _advance_clock(base_iso: str, minutes: int = 1) -> str:
    return (datetime.fromisoformat(base_iso) + timedelta(minutes=minutes)).isoformat()


@dataclass
class PehleApiApp:
    """Stateful API handler backed by RunStore for local dev, unit tests, and Lambda."""

    store: RunStore = field(default_factory=RunStore)

    def handle(self, event: dict[str, Any]) -> dict[str, Any]:
        http_ctx = (event.get("requestContext") or {}).get("http") or {}
        method = str(event.get("httpMethod") or http_ctx.get("method") or "GET").upper()
        path = str(event.get("rawPath") or event.get("path") or "/")
        headers = dict(event.get("headers") or {})
        query = dict(event.get("queryStringParameters") or {})

        if method == "OPTIONS":
            origin = {k.lower(): v for k, v in headers.items()}.get("origin")
            if origin and origin not in allowed_origins():
                return _error(403, "FORBIDDEN", "Origin is not allowed.", headers=headers)
            return {"statusCode": 204, "headers": cors_headers(headers), "body": ""}

        if PREVIEW_ROUTE.match(path) and method == "GET":
            res = preview_lambda.handler(event)
            return {
                **res,
                "headers": {**cors_headers(headers), **(res.get("headers") or {})},
            }

        caller = extract_caller(event, headers)
        if caller is None:
            return _error(401, "UNAUTHENTICATED", "Caller identity headers or authorizer claims are required.", headers=headers)
        if caller.role not in VALID_ROLES:
            return _error(403, "FORBIDDEN", "Unsupported caller role.", headers=headers)

        try:
            body = _parse_body(event)
        except ValueError as exc:
            return _error(400, "INVALID_INPUT", str(exc), headers=headers)

        logger.info(
            json.dumps(
                safe_log_payload(
                    {
                        "event": "api_request",
                        "method": method,
                        "path": path,
                        "role": caller.role,
                        "actor_id": caller.actor_id,
                        "query": query,
                        "body": body,
                    }
                )
            )
        )

        try:
            return self._route(method, path, query, body, caller, headers)
        except NotFoundError as exc:
            return _error(404, "NOT_FOUND", str(exc), headers=headers)
        except PermissionError as exc:
            return _error(403, "FORBIDDEN", str(exc), headers=headers)
        except ConflictError as exc:
            extra = {"alternative_bundle_id": exc.alternative_bundle_id} if exc.code == "ALREADY_CLAIMED" else None
            return _error(409, exc.code, exc.message, extra=extra, headers=headers)
        except ValueError as exc:
            return _error(400, "INVALID_INPUT", str(exc), headers=headers)

    def _route(
        self,
        method: str,
        path: str,
        query: dict[str, Any],
        body: dict[str, Any],
        caller: Caller,
        headers: dict[str, str],
    ) -> dict[str, Any]:
        if RUNS_ROUTE.match(path) and method == "POST":
            if caller.role != "coordinator":
                raise PermissionError("Only coordinators can start or reset replay runs.")
            scenario = body.get("scenario", "community.demo")
            request_id = body.get("request_id")
            if not request_id or not isinstance(request_id, str):
                raise ValueError("request_id is required.")
            as_of = body.get("as_of")
            if as_of is not None:
                timestamp(as_of)
            meta, created = self.store.create_or_get_run(caller.actor_id, scenario, request_id, as_of=as_of)
            payload = {
                "run_id": meta["run_id"],
                "as_of": meta["as_of"],
                "simulated": meta["simulated"],
                "forecast_at": meta["forecast_at"],
                "age_minutes": meta["age_minutes"],
                "state": meta["state"],
            }
            return _ok(201 if created else 200, payload, headers=headers)

        if match := FIELD_PLAN_ROUTE.match(path):
            if method != "GET":
                return _error(405, "METHOD_NOT_ALLOWED", "GET only", headers=headers)
            run_id = match.group(1)
            meta = self.store.get_run_meta(run_id)
            result = read_plan(query, caller.role, caller.actor_id, meta["as_of"],
                               lambda at: self.store.get_captures(run_id, at))
            return _ok(200, result, headers=headers)

        if match := DECISIONS_ROUTE.match(path):
            if method != "GET":
                return _error(405, "METHOD_NOT_ALLOWED", "Method not allowed.", headers=headers)
            run_id = match.group(1)
            meta = self.store.get_run_meta(run_id)
            as_of = query.get("as_of") or meta["as_of"]
            timestamp(as_of)

            farmer_id = query.get("farmer_id")
            crop = query.get("crop")
            stage = query.get("stage")
            zone_id = query.get("zone_id")
            if farmer_id:
                if caller.role == "farmer" and caller.actor_id != farmer_id:
                    raise PermissionError("Farmers can only view their own crop decisions.")
                farmer = self.store.get_farmer(run_id, farmer_id)
                crop = crop or farmer["crop"]
                stage = stage or farmer["stage"]
                zone_id = zone_id or farmer["zone_id"]

            eval_event: dict[str, Any] = {
                "scenario": "community.demo",
                "run_id": run_id,
                "as_of": as_of,
                **({"crop": crop} if crop else {}),
                **({"stage": stage} if stage else {}),
                **({"zone_id": zone_id} if zone_id else {}),
            }
            result = run_cycle.handler(eval_event, store=self.store)
            if result.get("status") == "error":
                err = result["error"]
                return _error(
                    result.get("statusCode", 503),
                    err["code"],
                    err["message"],
                    retryable=bool(err.get("retryable", True)),
                    headers=headers,
                )

            payload = decision_view(run_id, result)
            cursor = self.store.advance_clock(run_id, as_of)
            payload.update(cursor=cursor, read_only=timestamp(as_of) < timestamp(cursor))
            return _ok(200, payload, headers=headers)

        if match := ALERT_ROUTE.match(path):
            if method != "GET":
                return _error(405, "METHOD_NOT_ALLOWED", "Method not allowed.", headers=headers)
            run_id, alert_id = match.group(1), match.group(2)
            alert = self.store.get_alert(run_id, alert_id)
            if caller.role == "farmer":
                if caller.actor_id != alert["farmer_id"]:
                    raise PermissionError("Alert belongs to another farmer.")
            elif caller.role != "coordinator":
                raise PermissionError("Only the assigned farmer or coordinator can read alerts.")
            meta = self.store.get_run_meta(run_id)
            farmer = self.store.get_farmer(run_id, alert["farmer_id"])
            payload = {
                "alert_id": alert["alert_id"],
                "farmer_id": alert["farmer_id"],
                "farmer_name": farmer.get("name", alert["farmer_id"]),
                "crop": farmer.get("crop"),
                "stage": farmer.get("stage"),
                "status": alert["status"],
                **({"confirmed_at": alert["confirmed_at"]} if alert.get("confirmed_at") else {}),
                "send_time": alert["send_time"],
                "language": farmer.get("language", "hi-IN"),
                "text": alert.get("text") or demo_alert(farmer.get("crop"), farmer.get("stage"), alert.get("action_by")),
                "action_by": alert.get("action_by") or "2026-01-15T03:00:00+05:30",
                "audio_url": alert.get("audio_url"),
                "simulated": meta["simulated"],
            }
            return _ok(200, payload, headers=headers)

        if match := CONFIRM_ROUTE.match(path):
            if method != "PUT":
                return _error(405, "METHOD_NOT_ALLOWED", "Method not allowed.", headers=headers)
            if caller.role != "farmer":
                raise PermissionError("Only an assigned farmer can confirm an alert.")
            run_id, alert_id = match.group(1), match.group(2)
            farmer_id = body.get("farmer_id")
            if not farmer_id or not isinstance(farmer_id, str):
                raise ValueError("farmer_id is required.")
            if caller.actor_id != farmer_id:
                raise PermissionError("Caller identity does not match farmer_id.")
            meta = self.store.get_run_meta(run_id)
            server_time = _advance_clock(meta["as_of"], minutes=1)
            res, _ = self.store.confirm_alert(run_id, alert_id, farmer_id, server_time)
            return _ok(200, res, headers=headers)

        if match := DASHBOARD_ROUTE.match(path):
            if method != "GET":
                return _error(405, "METHOD_NOT_ALLOWED", "Method not allowed.", headers=headers)
            if caller.role != "coordinator":
                raise PermissionError("Only coordinators can view the community dashboard.")
            run_id = match.group(1)
            as_of = query.get("as_of")
            if as_of is not None:
                timestamp(as_of)
            return _ok(200, self.store.get_dashboard(run_id, as_of=as_of), headers=headers)

        if match := DISPATCH_ROUTE.match(path):
            if method == "PUT":
                result = self.store.update_dispatch(match.group(1), caller.role, caller.actor_id, body)
                return _ok(200, result, headers=headers)
            if method != "GET":
                return _error(405, "METHOD_NOT_ALLOWED", "Method not allowed.", headers=headers)
            if caller.role not in ("volunteer", "coordinator"):
                raise PermissionError("Only volunteers or coordinators can view dispatch.")
            run_id = match.group(1)
            as_of = query.get("as_of")
            if as_of is not None:
                timestamp(as_of)
            return _ok(200, self.store.get_dispatch(run_id, as_of=as_of), headers=headers)

        if match := CLAIM_ROUTE.match(path):
            if method != "PUT":
                return _error(405, "METHOD_NOT_ALLOWED", "Method not allowed.", headers=headers)
            if caller.role != "volunteer":
                raise PermissionError("Only volunteers can claim bundles.")
            run_id, bundle_id = match.group(1), match.group(2)
            volunteer_id = body.get("volunteer_id")
            if not volunteer_id or not isinstance(volunteer_id, str):
                raise ValueError("volunteer_id is required.")
            if caller.actor_id != volunteer_id:
                raise PermissionError("Caller identity does not match volunteer_id.")
            meta = self.store.get_run_meta(run_id)
            server_time = meta["as_of"]
            res, _ = self.store.claim_bundle(run_id, bundle_id, volunteer_id, server_time)
            return _ok(200, res, headers=headers)

        return _error(404, "NOT_FOUND", "Route not found.", headers=headers)

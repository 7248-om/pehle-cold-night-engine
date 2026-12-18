"""Run-scoped persistence for replay runs, idempotent decisions, confirmations, and bundle claims."""

from __future__ import annotations

import copy
import json
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from threading import RLock
from typing import Any

from .escalation import changes
from .forecast_alerts import (FIELDS, FORECAST, PRACTICE, alert_events, cleared, create_alerts,
                              dashboard_counts, farmer_decision, not_alerted_farmers, scope)
from .fulfillment import awaiting_approval, claim_open, history, transition, StaleDispatch
from .storage import ENTITIES, Run, request_key, token, utc

DATA = Path(__file__).resolve().parents[2] / "data"

SENSITIVE_CONTACT_KEYS = frozenset({
    "contact",
    "contact_handle",
    "phone",
    "phone_number",
    "mobile",
    "email",
})


def strip_contact_details(value: Any) -> Any:
    """Recursively remove contact/PII fields from public API payloads and logs."""
    if isinstance(value, list):
        return [strip_contact_details(item) for item in value]
    if isinstance(value, dict):
        return {
            key: strip_contact_details(val)
            for key, val in value.items()
            if key not in SENSITIVE_CONTACT_KEYS
        }
    return value


class ConflictError(Exception):
    """Raised when an atomic state transition fails (e.g., already claimed)."""

    def __init__(self, code: str, message: str, alternative_bundle_id: str | None = None):
        super().__init__(message)
        self.code = code
        self.message = message
        self.alternative_bundle_id = alternative_bundle_id


class NotFoundError(Exception):
    """Raised when a requested run, alert, or bundle does not exist."""


@dataclass
class RunStore:
    """In-memory DynamoDB-semantics store keyed by Run(pk, sk) with conditional writes."""

    items: dict[tuple[str, str], dict[str, Any]] = field(default_factory=dict)
    _run_counter: int = 0
    _inventory_lock: RLock = field(default_factory=RLock, init=False, repr=False, compare=False)
    _evaluations: dict[str, dict[tuple[str, str, str], dict[str, Any]]] = field(
        default_factory=dict, init=False, repr=False, compare=False
    )

    def _put_if_absent(self, item: dict[str, Any]) -> tuple[dict[str, Any], bool]:
        key = (item["pk"], item["sk"])
        if key in self.items:
            return copy.deepcopy(self.items[key]), False
        stored = copy.deepcopy(item)
        self.items[key] = stored
        return copy.deepcopy(stored), True

    def _collection(self, run: Run, kind: str) -> list[dict[str, Any]]:
        if kind not in ENTITIES:
            raise ValueError("Unknown collection")
        prefix = kind + "#"
        rows = [
            copy.deepcopy(record)
            for (pk, sk), record in sorted(self.items.items())
            if pk == run.pk and sk.startswith(prefix)
        ]
        return rows

    def create_or_get_run(
        self,
        coordinator_id: str,
        scenario: str,
        request_id: str,
        as_of: str | None = None,
    ) -> tuple[dict[str, Any], bool]:
        """Idempotently initialize an isolated run copy of the seed for (coordinator_id, request_id)."""
        token(coordinator_id)
        token(request_id)
        if scenario not in (FORECAST, PRACTICE):
            raise ValueError("Unsupported scenario")

        req = request_key(coordinator_id, request_id)
        existing_req = self.items.get((req["pk"], req["sk"]))
        if existing_req is not None:
            meta = self.items[(Run(existing_req["run_id"]).pk, "META")]
            return copy.deepcopy(meta), False

        seed = json.loads((DATA / "community.demo.json").read_text(encoding="utf-8"))
        if scenario == FORECAST:
            seed["alerts"], seed["confirmations"] = [], []
        self._run_counter += 1
        run_id = f"R{self._run_counter}"
        run = Run(run_id)
        run_as_of = as_of or seed["as_of"]
        forecast_at = "2026-01-14T21:00:00+05:30"
        age_minutes = max(
            0,
            int(
                (
                    datetime.fromisoformat(run_as_of) - datetime.fromisoformat(forecast_at)
                ).total_seconds()
                // 60
            ),
        )
        meta = {
            **run.meta,
            "run_id": run_id,
            "coordinator_id": coordinator_id,
            "scenario": scenario,
            "as_of": run_as_of,
            "simulated": bool(seed.get("simulated", True)),
            "forecast_at": forecast_at,
            "age_minutes": age_minutes,
            "state": "READY",
        }
        self.items[(meta["pk"], meta["sk"])] = copy.deepcopy(meta)
        self.items[(req["pk"], req["sk"])] = {**req, "run_id": run_id}

        entity_map = {
            "zones": "ZONE",
            "farmers": "FARMER",
            "shelters": "SHELTER",
            "collection_points": "POINT",
            "stock": "STOCK",
            "bundles": "BUNDLE",
            "volunteers": "VOLUNTEER",
            "alerts": "ALERT",
            "confirmations": "CONFIRM",
            "alert_history": "HISTORY",
            "claims": "CLAIM",
        }
        for section, kind in entity_map.items():
            for row in seed.get(section, []):
                clean_row = strip_contact_details(row)
                item = run.item(kind, clean_row)
                self.items[(item["pk"], item["sk"])] = copy.deepcopy(item)

        if scenario == FORECAST:
            self._refresh_alerts(run, run_as_of)
        return copy.deepcopy(meta), True

    def get_captures(self, run_id, as_of):
        from .field_plan import captures
        from .timing import timestamp
        self.get_run_meta(run_id)
        return [c for c in captures() if timestamp(c["fetched_at"]) <= timestamp(as_of)]

    def get_run_meta(self, run_id: str) -> dict[str, Any]:
        run = Run(run_id)
        meta = self.items.get((run.pk, "META"))
        if meta is None:
            raise NotFoundError(f"Run {run_id} not found")
        return copy.deepcopy(meta)

    def _refresh_alerts(self, run, as_of):
        from lambdas.evaluate_night import handler
        now = datetime.fromisoformat(as_of)
        alerts = self._collection(run, "ALERT")
        farmers = {f["farmer_id"]: f for f in self._collection(run, "FARMER")}
        decisions = {}
        results = {}
        if self.get_run_meta(run.run_id)["scenario"] == FORECAST:
            for key in {scope(f) for f in farmers.values()}:
                result = handler(dict(scenario=PRACTICE, as_of=as_of, **dict(zip(FIELDS, key))))
                if result["status"] != "ok":
                    raise ValueError("Forecast unavailable")
                results[key] = result
                decisions[key] = farmer_decision(result)
            self._evaluations[run.pk] = results
            for operation in create_alerts(run, farmers.values(), decisions,
                                           {a["farmer_id"] for a in alerts}, now, "2026-01-14"):
                self._put_if_absent(operation["Put"]["Item"])
        for alert in alerts:
            fields = ({"status": "CLEARED"} if cleared(alert, farmers, decisions)
                      else changes(alert, now))
            self.items[(alert["pk"], alert["sk"])].update(fields)

    def advance_clock(self, run_id, as_of):
        """Keep the latest replay cursor when a previous forecast is previewed."""
        run = Run(run_id)
        meta = self.items[(run.pk, "META")]
        if datetime.fromisoformat(as_of) > datetime.fromisoformat(meta["as_of"]):
            self._refresh_alerts(run, as_of)
            meta["as_of"] = as_of
        return meta["as_of"]

    def save_forecast_once(
        self,
        run_id: str,
        zone_id: str,
        fetched_at: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], bool]:
        run = Run(run_id)
        record = run.item(
            "FORECAST",
            {
                "zone_id": zone_id,
                "fetched_at": fetched_at,
                "payload": copy.deepcopy(payload),
            },
        )
        return self._put_if_absent(record)

    def save_decision_once(
        self,
        run_id: str,
        zone_id: str,
        crop: str,
        stage: str,
        fetched_at: str,
        payload: dict[str, Any],
    ) -> tuple[dict[str, Any], bool]:
        """Persist a decision record once for (run_id, zone_id, crop, stage, fetched_at)."""
        run = Run(run_id)
        record = run.item(
            "DECISION",
            {
                "zone_id": zone_id,
                "crop": crop,
                "stage": stage,
                "fetched_at": fetched_at,
                "payload": copy.deepcopy(payload),
            },
        )
        return self._put_if_absent(record)

    def list_decisions(
        self,
        run_id: str,
        zone_id: str,
        crop: str,
        stage: str,
    ) -> list[dict[str, Any]]:
        run = Run(run_id)
        prefix = f"DECISION#{token(zone_id)}#{token(crop)}#{token(stage)}#"
        return [
            copy.deepcopy(record)
            for (pk, sk), record in sorted(self.items.items())
            if pk == run.pk and sk.startswith(prefix)
        ]

    def latest_decision(
        self,
        run_id: str,
        as_of: str,
        zone_id: str,
        crop: str,
        stage: str,
    ) -> dict[str, Any] | None:
        """Query newest persisted decision with fetched_at <= as_of (supports backward scrubbing)."""
        run = Run(run_id)
        query = run.latest("DECISION", as_of, zone_id=zone_id, crop=crop, stage=stage)
        start = query["ExpressionAttributeValues"][":start"]
        end = query["ExpressionAttributeValues"][":end"]
        matches = [
            record
            for (pk, sk), record in self.items.items()
            if pk == run.pk and start <= sk <= end
        ]
        if not matches:
            return None
        newest = max(matches, key=lambda rec: rec["sk"])
        return copy.deepcopy(newest)

    def get_farmer(self, run_id: str, farmer_id: str) -> dict[str, Any]:
        run = Run(run_id)
        self.get_run_meta(run_id)
        key = run.key("FARMER", farmer_id=farmer_id)
        farmer = self.items.get((key["pk"], key["sk"]))
        if farmer is None:
            raise NotFoundError(f"Farmer {farmer_id} not found")
        return copy.deepcopy(farmer)

    def get_alert(self, run_id: str, alert_id: str) -> dict[str, Any]:
        run = Run(run_id)
        self.get_run_meta(run_id)
        key = run.key("ALERT", alert_id=alert_id)
        alert = self.items.get((key["pk"], key["sk"]))
        if alert is None:
            raise NotFoundError(f"Alert {alert_id} not found")
        return copy.deepcopy(alert)

    def confirm_alert(
        self,
        run_id: str,
        alert_id: str,
        farmer_id: str,
        at: str,
    ) -> tuple[dict[str, Any], bool]:
        """Record farmer confirmation idempotently; repeat returns original confirmation."""
        run = Run(run_id)
        meta = self.get_run_meta(run_id)
        if meta.get("state") != "READY":
            raise ConflictError("RUN_NOT_READY", "Run is not ready.")

        alert = self.get_alert(run_id, alert_id)
        if alert["farmer_id"] != farmer_id:
            raise PermissionError("Alert belongs to another farmer")

        confirm_key = run.key("CONFIRM", alert_id=alert_id)
        existing_confirm = self.items.get((confirm_key["pk"], confirm_key["sk"]))
        if existing_confirm is not None and alert.get("status") == "CONFIRMED":
            return {
                "alert_id": alert_id,
                "farmer_id": farmer_id,
                "status": "CONFIRMED",
                "confirmed_at": existing_confirm["confirmed_at"],
            }, False

        if alert.get("status") not in ("PENDING", "REMINDED", "FLAGGED"):
            raise ConflictError("INVALID_ALERT_STATE", "Alert cannot be confirmed.")

        confirmed_at = at
        stored_alert = self.items[(run.key("ALERT", alert_id=alert_id)["pk"], run.key("ALERT", alert_id=alert_id)["sk"])]
        stored_alert["status"] = "CONFIRMED"
        stored_alert["confirmed_at"] = confirmed_at

        confirm_record = run.item(
            "CONFIRM",
            {"alert_id": alert_id, "farmer_id": farmer_id, "confirmed_at": confirmed_at},
        )
        self.items[(confirm_record["pk"], confirm_record["sk"])] = confirm_record

        audit = run.item(
            "AUDIT",
            {
                "timestamp": utc(at),
                "event_id": f"confirmed.{alert_id}",
                "event": "confirmed",
                "entity_id": alert_id,
                "actor": farmer_id,
            },
        )
        self._put_if_absent(audit)
        return {
            "alert_id": alert_id,
            "farmer_id": farmer_id,
            "status": "CONFIRMED",
            "confirmed_at": confirmed_at,
        }, True

    def get_dashboard(self, run_id: str, as_of: str | None = None) -> dict[str, Any]:
        run = Run(run_id)
        meta = self.get_run_meta(run_id)
        farmers = {f["farmer_id"]: f for f in self._collection(run, "FARMER")}
        zones = {z["zone_id"]: z for z in self._collection(run, "ZONE")}
        alerts = self._collection(run, "ALERT")
        confirmations = self._collection(run, "CONFIRM")
        history = self._collection(run, "HISTORY")

        confirmed_farmers = {c["farmer_id"] for c in confirmations}
        follow_up = []
        for alert in alerts:
            if alert["status"] in ("CONFIRMED", "CLEARED"):
                continue
            farmer = farmers.get(alert["farmer_id"], {})
            zone = zones.get(farmer.get("zone_id", ""), {})
            follow_up.append(
                {
                    "farmer_id": alert["farmer_id"],
                    "name": farmer.get("name", alert["farmer_id"]),
                    "zone": zone.get("name", farmer.get("zone_id", "")),
                    "alert_id": alert["alert_id"],
                    "status": alert["status"],
                }
            )

        latest_as_of = as_of or meta["as_of"]
        if confirmations:
            latest_conf = max(c["confirmed_at"] for c in confirmations)
            if datetime.fromisoformat(latest_conf) > datetime.fromisoformat(latest_as_of):
                latest_as_of = latest_conf

        return {
            "as_of": latest_as_of,
            **dashboard_counts(meta, len(farmers), len(confirmed_farmers), follow_up),
            "sent_total": sum(a["audience"] == "farmer" for a in alerts),
            "confirmed": len(confirmed_farmers),
            "follow_up": follow_up,
            "alert_events": alert_events(alerts, confirmations, farmers,
                                         {k: z.get("name", k) for k, z in zones.items()}),
            "not_alerted": not_alerted_farmers(
                farmers.values(),
                alerts,
                self._evaluations.get(run.pk, {}),
                {k: z.get("name", k) for k, z in zones.items()},
            ),
            "history": [
                {
                    "night": row["night"],
                    "outcome": row["outcome"],
                    "simulated": bool(row.get("simulated", True)),
                }
                for row in sorted(history, key=lambda r: r["night"], reverse=True)
            ],
        }

    def update_dispatch(self, run_id, role, actor, body):
        with self._inventory_lock:
            run = Run(run_id)
            meta = self.get_run_meta(run_id)
            if meta["state"] != "READY":
                raise ConflictError("RUN_NOT_READY", "Run is not ready.")
            if role == "coordinator" and actor != meta["coordinator_id"]:
                raise PermissionError("Only the run coordinator can change assignments.")

            def get(key):
                return self.items.get((key["pk"], key["sk"]))
            try:
                writes = transition(run, get, self._collection(run, "SHELTER"), role, actor, body, meta["as_of"])
            except StaleDispatch as exc:
                raise ConflictError("STATE_CHANGED", str(exc)) from exc
            self.items.update({(row["pk"], row["sk"]): row for row, _ in writes})
            return self._dispatch_snapshot(run_id, None)

    def get_dispatch(self, run_id: str, as_of: str | None = None) -> dict[str, Any]:
        with self._inventory_lock:
            return self._dispatch_snapshot(run_id, as_of)

    def _dispatch_snapshot(self, run_id, as_of):
        run = Run(run_id)
        meta = self.get_run_meta(run_id)
        bundles = self._collection(run, "BUNDLE")
        shelters = self._collection(run, "SHELTER")
        zones = self._collection(run, "ZONE")
        stock = self._collection(run, "STOCK")
        points = self._collection(run, "POINT")
        return {
            "as_of": as_of or meta["as_of"],
            "simulated": meta["simulated"],
            "state": "SCRIPTED",
            "events": history(self._collection(run, "AUDIT")),
            "approval": (self.items.get((run.key("APPROVAL")["pk"], run.key("APPROVAL")["sk"])) or {}).get("status"),
            "bundles": [
                {
                    "bundle_id": b["bundle_id"],
                    **({"revision": b["revision"]} if "revision" in b else {}),
                    "point_id": b["point_id"],
                    "destination_zone_id": b["destination_zone_id"],
                    "item_type": b["item_type"],
                    "quantity": b["quantity"],
                    "status": b["status"],
                    **({"volunteer_id": b["volunteer_id"]} if "volunteer_id" in b else {}),
                }
                for b in bundles
            ],
            "shelters": [
                {k: v for k, v in s.items() if k not in ("pk", "sk")} for s in shelters
            ],
            "zones": [
                {k: v for k, v in z.items() if k not in ("pk", "sk")} for z in zones
            ],
            "stock": [
                {k: v for k, v in st.items() if k not in ("pk", "sk")} for st in stock
            ],
            "collection_points": [
                {k: v for k, v in pt.items() if k not in ("pk", "sk")} for pt in points
            ],
        }

    def claim_bundle(
        self,
        run_id: str,
        bundle_id: str,
        volunteer_id: str,
        at: str,
    ) -> tuple[dict[str, Any], bool]:
        """Atomically claim a bundle; repeat by winner returns original claim, else 409 reroute."""
        with self._inventory_lock:
            return self._claim_locked(run_id, bundle_id, volunteer_id, at)

    def _claim_locked(self, run_id, bundle_id, volunteer_id, at):
        run = Run(run_id)
        meta = self.get_run_meta(run_id)
        if meta.get("state") != "READY":
            raise ConflictError("RUN_NOT_READY", "Run is not ready.")

        vol_key = run.key("VOLUNTEER", volunteer_id=volunteer_id)
        if (vol_key["pk"], vol_key["sk"]) not in self.items:
            raise NotFoundError(f"Volunteer {volunteer_id} not found")

        bundle_key = run.key("BUNDLE", bundle_id=bundle_id)
        bundle = self.items.get((bundle_key["pk"], bundle_key["sk"]))
        if bundle is None:
            raise NotFoundError(f"Bundle {bundle_id} not found")

        claim_key = run.key("CLAIM", bundle_id=bundle_id)
        existing_claim = self.items.get((claim_key["pk"], claim_key["sk"]))
        if bundle["status"] not in ("claimed", "available") or bundle.get("reassigned"):
            raise ConflictError("STATE_CHANGED", "Bundle already assigned or delivered.")
        approval_key = run.key("APPROVAL")
        if existing_claim is None and awaiting_approval(self.items.get((approval_key["pk"], approval_key["sk"]))):
            raise ConflictError("AWAITING_APPROVAL", "The coordinator has not approved the pickup plan yet.")
        if bundle["status"] == "claimed":
            if existing_claim is not None and existing_claim["volunteer_id"] == volunteer_id:
                return {
                    "bundle_id": bundle_id,
                    "volunteer_id": volunteer_id,
                    "status": "claimed",
                    "claimed_at": existing_claim["claimed_at"],
                }, False
            alt = next(
                (
                    b["bundle_id"]
                    for b in self._collection(run, "BUNDLE")
                    if b["status"] == "available" and b["bundle_id"] != bundle_id and claim_open(meta, b)
                    and self.items.get((run.pk, run.key("STOCK", **b)["sk"]), {}).get("quantity", 0)
                    >= b["quantity"]
                ),
                None,
            )
            raise ConflictError("ALREADY_CLAIMED", "Choose another bundle.", alternative_bundle_id=alt)

        if not claim_open(meta, bundle):
            raise ConflictError("WINDOW_CLOSED", "The destination pickup window is not open.")
        qty = bundle["quantity"]
        if qty <= 0 or int(qty) != qty:
            raise ValueError("Bundle quantity must be a positive integer")

        stock_key = run.key(
            "STOCK",
            point_id=bundle["point_id"],
            item_type=bundle["item_type"],
            size=bundle["size"],
        )
        stock = self.items.get((stock_key["pk"], stock_key["sk"]))
        if stock is None or stock["quantity"] < qty:
            raise ConflictError("INSUFFICIENT_STOCK", "Stock unavailable for bundle.")

        audit_time = utc(at)
        stock["quantity"] -= qty
        bundle["status"] = "claimed"
        bundle["volunteer_id"] = volunteer_id

        claim_record = run.item(
            "CLAIM",
            {
                "bundle_id": bundle_id,
                "volunteer_id": volunteer_id,
                "status": "claimed",
                "claimed_at": at,
            },
        )
        self.items[(claim_record["pk"], claim_record["sk"])] = claim_record

        audit = run.item(
            "AUDIT",
            {
                "timestamp": audit_time,
                "event_id": f"claimed.{bundle_id}",
                "event": "claimed",
                "entity_id": bundle_id,
                "actor": volunteer_id,
            },
        )
        self._put_if_absent(audit)
        return {
            "bundle_id": bundle_id,
            "volunteer_id": volunteer_id,
            "status": "claimed",
            "claimed_at": at,
        }, True

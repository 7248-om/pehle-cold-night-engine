"""Role-scoped API for the loopback-only Pehle simulator."""

from datetime import timedelta
import re
import time
from secrets import token_urlsafe
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

from botocore.exceptions import ClientError

from pehle_engine.presentation import decision_view
from pehle_engine.storage import Run, request_key, token
from pehle_engine.forecast_alerts import (FORECAST, PRACTICE, alert_events, dashboard_counts,
                                          not_alerted_farmers, scope)
from pehle_engine.hindi import demo_alert
from pehle_engine.night_flow import night_view, state_at
from pehle_engine.timing import timestamp
from pehle_engine.farm_work import change
from pehle_engine.transactions import confirm, open_alert, transact_items, save_night
from replay import advance, native


class Problem(Exception):
    def __init__(self, status, code, message, **details):
        super().__init__(message)
        self.status = status
        self.body = {"error": {"code": code, "message": message,
                               "retryable": status == 503, **details}}


def invalid(message):
    raise Problem(400, "INVALID_INPUT", message)


def require(allowed):
    if not allowed:
        raise Problem(403, "FORBIDDEN", "This action is outside your assigned role.")


def pick(row, *fields):
    return {field: row[field] for field in fields if field in row}


def validate(data, *fields):
    if len(fields) == 1 and not data:
        invalid(f"{fields[0]} is required.")
    if not isinstance(data, dict) or set(data) != set(fields):
        invalid("Expected fields: " + ", ".join(fields))
    for value in data.values():
        token(value)


def missing():
    raise Problem(404, "NOT_FOUND", "Unknown run or record.")


class LocalAPI:
    def __init__(self, demo):
        self.demo = demo
        self.sessions = {}

    def session(self, run, actor):
        """A local role selector for fictional profiles, never a production login."""
        meta = self.demo.metadata(run)
        if meta["state"] != "READY":
            raise Problem(409, "RUN_CLOSED", "Select a ready replay.")
        for role in ("COORDINATOR", "FARMER"):
            key = run.key(role, **{role.lower() + "_id": actor})
            if self.get(key):
                credential = token_urlsafe(32)
                self.remember("Bearer " + credential, run, role, actor)
                return {"token": credential, "run_id": run.run_id, "role": role, "actor": actor}
        missing()

    def remember(self, authorization, run, role, actor):
        self.sessions[authorization] = (run, role, actor)

    def lookup(self, authorization):
        """Return (run, role, actor) for a bearer value, or None."""
        return self.sessions.get(authorization)

    def get(self, key):
        return self.demo.table.get_item(Key=key, ConsistentRead=True).get("Item")

    def start(self, actor, body):
        validate(body, "scenario", "request_id")
        if body["scenario"] not in (FORECAST, PRACTICE):
            invalid("Unknown replay scenario.")
        key = request_key(actor, body["request_id"])
        mapping = self.get(key)
        if mapping:
            run = Run(mapping["run_id"])
        else:
            # The local HTTPServer serializes requests. Store the mapping after successful seeding.
            run = Run(uuid4().hex)
            self.demo.seed(run, body["scenario"])
            record = {**key, "run_id": run.run_id}
            if self.demo.ttl_seconds:
                record["expires_at"] = self.demo.metadata(run)["expires_at"]
            self.demo.table.put_item(Item=record,
                                     ConditionExpression="attribute_not_exists(pk)")
        try:
            if mapping and mapping.get("expires_at", float("inf")) <= time.time():
                raise KeyError(run.run_id)
            status = self.demo.status(run)
        except KeyError:
            raise Problem(410, "REPLAY_EXPIRED", "Start a new replay.") from None
        at = timestamp(status["forecast_at"])
        status.update(forecast_at=at.isoformat(),
                      age_minutes=int((timestamp(status["as_of"]) - at).total_seconds() // 60))
        return (200 if mapping else 201), status

    def dashboard(self, run, meta):
        zones = {z["zone_id"]: z["name"] for z in self.demo.rows(run, "ZONE")}
        farmers = {f["farmer_id"]: f for f in self.demo.rows(run, "FARMER")}
        follow_up, confirmed = [], set()
        alerts = list(self.demo.rows(run, "ALERT"))
        for row in alerts:
            if row["audience"] != "farmer" or row["status"] == "CLEARED":
                continue
            farmer = farmers[row["farmer_id"]]
            if row["status"] == "CONFIRMED":
                confirmed.add(row["farmer_id"])
            else:
                follow_up.append({**pick(row, "farmer_id", "alert_id", "status"),
                                  "name": farmer["name"], "zone": zones[farmer["zone_id"]]})
        history = [pick(h, "night", "outcome", "simulated") for h in self.demo.rows(run, "HISTORY")]
        as_of = timestamp(meta["as_of"])
        evaluations, latest_at = {}, {}
        for row in self.demo.rows(run, "DECISION"):
            fetched_at = timestamp(row["fetched_at"])
            if fetched_at > as_of:
                continue
            key = scope(row)
            if key not in latest_at or fetched_at > latest_at[key]:
                latest_at[key] = fetched_at
                evaluations[key] = native(row["result"])
        return {"as_of": meta["as_of"], **dashboard_counts(meta, len(farmers), len(confirmed), follow_up),
                "sent_total": sum(a["audience"] == "farmer" for a in alerts),
                "confirmed": len(confirmed),
                "follow_up": follow_up, "history": history[::-1],
                "alert_events": alert_events(alerts, list(self.demo.rows(run, "CONFIRM")), farmers, zones),
                "not_alerted": not_alerted_farmers(farmers.values(), alerts, evaluations, zones),
                "simulated": True}

    def night(self, run, meta, farm, as_of=None):
        row = self.get(run.key("NIGHT", farm_id=farm["farm_id"], night=meta["night"]))
        cursor = timestamp(meta["as_of"])
        now = timestamp(as_of) if as_of else cursor
        if now > cursor:
            invalid("Move the replay clock forward first.")
        try:
            capture = self.demo.snapshot(run, now.isoformat())
        except KeyError:
            raise
        except LookupError as exc:
            raise Problem(503, "NO_FORECAST", "No forecast is stored for this time yet.") from exc
        night = native(row)
        alert = (night["alert"] and self.get(run.key("ALERT", alert_id=night["alert"]["alert_id"]))) or {}
        view = night_view(night, alert, now, cursor, capture)
        if view["alert"] and self.demo.messenger:
            view["message"] = self.demo.messenger.status(run.run_id)
        if (view.get("outdated") and view["state"] != "action_done" and not view["read_only"]
                and now.hour != 8):
            preview = change("plan", {"revision": view["revision"], "conservative": view["conservative"]},
                             night, now.isoformat(), capture)
            view["proposal"] = pick(preview, "tasks", "skipped", "benefit")
        return view

    def farm_request(self, method, run, role, actor, meta, farm_id, action, query, body):
        farm = self.get(run.key("FARM", farm_id=farm_id))
        if not farm:
            missing()
        require(role == "FARMER" and farm["farmer_id"] == actor)
        if method == "GET" and action == "night":
            args = parse_qs(query, keep_blank_values=True, strict_parsing=True) if query else {}
            if set(args) - {"as_of"} or any(len(v) != 1 for v in args.values()):
                invalid("Only as_of is accepted.")
            return 200, self.night(run, meta, farm, args.get("as_of", [None])[0])
        steps = {"resources": "PUT", "plan": "POST", "done": "PUT", "observations": "PUT", "outage": "PUT"}
        if action in steps and method == steps[action] and not query:
            key = run.key("NIGHT", farm_id=farm_id, night=meta["night"])
            row = self.get(key)
            if not row or "alert_opened" not in row["times"]:
                raise Problem(409, "WRONG_STATE", "Open the alert first.")
            if not isinstance(body, dict) or type(body.get("revision")) is not int:
                invalid("Supply a revision.")
            if body["revision"] != row["revision"]:
                raise Problem(409, "STATE_CHANGED", "Refresh before trying again.")
            at = meta["as_of"]
            try:
                event = change(action, body, native(row), at, self.demo.snapshot(run, at))
            except ValueError as exc:
                invalid(str(exc))
            record = {k: v for k, v in row.items() if k not in ("pk", "sk")}
            record["work"] = [*row.get("work", []), dict(event, at=at)]
            record["revision"] += 1
            guard = {"ConditionCheck": {"Key": run.meta, "ConditionExpression": "as_of = :at",
                                        "ExpressionAttributeValues": {":at": at}}}
            self.commit(lambda: None, [guard, save_night(run, record, row["revision"])])
            return 200, self.night(run, meta, farm)
        if method == "PUT" and action == "alert/opened" and not query:
            validate(body)
            key = run.key("NIGHT", farm_id=farm_id, night=meta["night"])

            def opened():
                row = self.get(key)
                return row if "alert_opened" in row["times"] else None

            row = self.get(key)
            state = state_at(row, timestamp(meta["as_of"]))
            if state not in ("alert_sent", "alert_opened"):
                raise Problem(409, "WRONG_STATE", "There is no alert to open tonight.", state=state)
            record = {k: v for k, v in row.items() if k not in ("pk", "sk")}
            self.commit(opened, open_alert(run, record, actor, meta["as_of"]))
            return 200, self.night(run, meta, farm)
        missing()

    def write_once(self, key, plan):
        return self.commit(lambda: self.get(key), plan)

    def commit(self, saved, plan):
        """Run a conditional write. `saved` returns the earlier result when this one already happened."""
        existing = saved()
        if existing:
            return existing
        try:
            self.demo.client.transact_write_items(
                TransactItems=transact_items(self.demo.table.name, plan))
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            existing = saved()
            if existing:
                return existing
            if any(r["Code"] == "ConditionalCheckFailed"
                   for r in exc.response.get("CancellationReasons", [])):
                raise Problem(409, "STATE_CHANGED", "Refresh before trying again.") from exc
            raise
        return saved()

    def request(self, method, path, authorization, body=None):
        found = self.lookup(authorization)
        if not found:
            raise Problem(401, "UNAUTHENTICATED", "Select a local demo profile.")
        run, role, actor = found
        coordinator = role == "COORDINATOR"
        url = urlsplit(path)
        if method == "POST" and url.path == "/v1/runs" and not url.query:
            require(coordinator)
            return self.start(actor, body)
        route = re.fullmatch(r"/v1/runs/([A-Za-z0-9_-]+)/(.+)", url.path)
        if not route:
            missing()
        require(run.run_id == route[1])
        meta = self.demo.metadata(run)
        if meta["state"] != "READY":
            raise Problem(409, "RUN_CLOSED", "Select a ready replay.")
        action = route[2]
        farm = re.fullmatch(r"farms/([A-Za-z0-9_-]+)/(.+)", action)
        if farm:
            return self.farm_request(method, run, role, actor, meta, farm[1], farm[2], url.query, body)
        if action == "field-plan/multi-night":
            from pehle_engine.multi_night import read_multi_night
            if method != "GET":
                raise Problem(405, "METHOD_NOT_ALLOWED", "GET only")
            args = parse_qs(url.query, keep_blank_values=True, strict_parsing=True) if url.query else {}
            if any(len(values) != 1 for values in args.values()):
                invalid("Duplicate parameter")
            try:
                return 200, read_multi_night({k: v[0] for k, v in args.items()}, role.lower(), actor)
            except PermissionError as exc:
                raise Problem(403, "FORBIDDEN", str(exc)) from exc
            except ValueError as exc:
                invalid(str(exc))
        if action == "field-plan/compare":
            from pehle_engine.farm_options import read_compare
            if method != "GET":
                raise Problem(405, "METHOD_NOT_ALLOWED", "GET only")
            args = parse_qs(url.query, keep_blank_values=True, strict_parsing=True) if url.query else {}
            if any(len(values) != 1 for values in args.values()):
                invalid("Duplicate parameter")

            def get_compare_captures(at):
                try:
                    return [self.demo.snapshot(run, at)]
                except KeyError:
                    raise
                except LookupError:
                    return []

            try:
                return 200, read_compare({k: v[0] for k, v in args.items()}, role.lower(),
                                         actor, meta["as_of"], get_compare_captures)
            except PermissionError as exc:
                raise Problem(403, "FORBIDDEN", str(exc)) from exc
            except ValueError as exc:
                invalid(str(exc))
        if action == "field-plan":
            from pehle_engine.field_plan import read_plan
            if method != "GET":
                raise Problem(405, "METHOD_NOT_ALLOWED", "GET only")
            args = parse_qs(url.query, keep_blank_values=True, strict_parsing=True)
            if any(len(values) != 1 for values in args.values()):
                invalid("Duplicate parameter")

            def get_captures(at):
                try:
                    return [self.demo.snapshot(run, at)]
                except KeyError:
                    raise
                except LookupError:
                    return []

            try:
                return 200, read_plan({k: v[0] for k, v in args.items()}, role.lower(),
                                      actor, meta["as_of"], get_captures)
            except PermissionError as exc:
                raise Problem(403, "FORBIDDEN", str(exc)) from exc
        if action == "decisions" and method == "GET":
            require(coordinator)
            args = parse_qs(url.query, keep_blank_values=True, strict_parsing=True)
            if set(args) != {"farmer_id"} or len(args["farmer_id"]) != 1:
                invalid("Supply one farmer_id.")
            farmer = token(args["farmer_id"][0])
            if not self.get(run.key("FARMER", farmer_id=farmer)):
                missing()
            try:
                result = advance(self.demo, run, meta["as_of"], farmer)
            except (ValueError, LookupError) as exc:
                raise Problem(503, "FORECAST_UNAVAILABLE", "Replay forecast unavailable.") from exc
            return 200, {**result, **decision_view(run.run_id, result)}
        if url.query:
            invalid("Unexpected query parameters.")
        if action == "dashboard" and method == "GET":
            require(coordinator)
            return 200, self.dashboard(run, meta)
        alert = re.fullmatch(r"alerts/([A-Za-z0-9_-]+)(/confirmation)?", action)
        if alert:
            require(role == "FARMER")
            row = self.get(run.key("ALERT", alert_id=alert[1]))
            if not row:
                missing()
            require(row["farmer_id"] == actor)
            if method == "GET" and not alert[2]:
                farmer = self.get(run.key("FARMER", farmer_id=actor))
                receipt = {}
                if row.get("confirmed_at"):
                    receipt["confirmed_at"] = timestamp(row["confirmed_at"]).isoformat()
                return 200, {**receipt, "farmer_name": farmer["name"], **pick(farmer, "crop", "stage"),
                             **pick(row, "alert_id", "farmer_id", "status", "send_time"),
                             "language": "hi-IN", "simulated": True, "audio_url": None,
                             "text": demo_alert(farmer.get("crop"), farmer.get("stage"), row.get("action_by")),
                             "action_by": row.get("action_by") or (timestamp(row["send_time"]) + timedelta(hours=6)).isoformat()}
            if method == "PUT" and alert[2]:
                validate(body, "farmer_id")
                require(body["farmer_id"] == actor)
                saved = self.write_once(run.key("CONFIRM", alert_id=alert[1]),
                                        confirm(run, alert[1], actor, meta["as_of"]))
                return 200, {"alert_id": alert[1], "farmer_id": actor, "status": "CONFIRMED",
                             "confirmed_at": timestamp(saved["confirmed_at"]).isoformat()}
        missing()

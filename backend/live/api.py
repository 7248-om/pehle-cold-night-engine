"""Live-mode API under /v2. Real accounts, real farms, real forecasts. No replay clock.

Roles:
- admin: everything, including users of any role, villages, zones and the audit log.
- coordinator: farmers, farms and forecasts in their own villages.
- farmer: their own profile and farms, and tonight's check for those farms.
"""

import re
import secrets
import time
from datetime import date, datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

from .auth import Auth, AuthError, normal_email
from .night import (POSITIONS, crop_rules, default_costs, fetch_forecast, ist_now, night_key,
                    refresh_due, tonight)
from . import guest, notify, practice
from .photos import PhotoError, clean_jpeg
from .store import Conflict

ROLES = ("admin", "coordinator", "farmer")
LANGS = ("hi", "en")
CONSENT_VERSION = "2026-12-18"
SIGNUP_TTL = 60 * 60          # an unverified registration is forgotten after an hour
MAX_OPEN_SIGNUPS = 200        # unverified registrations at once, against bulk spam
PLANT_PER_HOUR = 20           # AI photo questions per person, because the key has a shared limit
MAX_PENDING = 500             # verified registrations waiting for approval
FARMS_PER_FARMER = 3
PHOTOS_PER_FARM = 30
ALERT_EMAILS_PER_NIGHT = 3    # per farm; a real forecast that keeps changing must not flood anyone
INVITE_GAP_MINUTES = 10       # between two delivered invitations to the same person
STATUSES = ("active", "pending", "disabled", "rejected")
ID = re.compile(r"[a-z0-9][a-z0-9-]{1,47}")


class LiveProblem(Exception):
    def __init__(self, status, code, message):
        super().__init__(message)
        self.status = status
        self.body = {"error": {"code": code, "message": message, "retryable": status == 503}}


def bad(message):
    raise LiveProblem(400, "INVALID_INPUT", message)


def forbid(message="This action is outside your role."):
    raise LiveProblem(403, "FORBIDDEN", message)


def text(body, name, low=1, high=80, required=True):
    value = body.get(name)
    if value is None and not required:
        return None
    if not isinstance(value, str) or not low <= len(value.strip()) <= high:
        bad(f"{name} must be {low}–{high} characters.")
    return value.strip()


def number(body, name, low, high, whole=False):
    value = body.get(name)
    if type(value) not in ((int,) if whole else (int, float)) or not low <= value <= high:
        bad(f"{name} must be a {'whole ' if whole else ''}number from {low} to {high}.")
    return value


def only(body, allowed, required=()):
    if not isinstance(body, dict):
        bad("Expected a JSON object.")
    extra = set(body) - set(allowed)
    if extra:
        bad("Unknown fields: " + ", ".join(sorted(extra)))
    missing = [k for k in required if k not in body]
    if missing:
        bad("Missing fields: " + ", ".join(missing))


class Binary:
    """A non-JSON response body, such as a photo."""

    def __init__(self, data, content_type):
        self.data, self.content_type = data, content_type


def new_id(prefix):
    return f"{prefix}-{secrets.token_hex(4)}"


def utc_now():
    return datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


class LiveAPI:
    def __init__(self, store, secret, mailer, now=ist_now, fetcher=None, codes_per_window=3, photos=None):
        self.store = store
        self.photos = photos
        self.auth = Auth(store, secret, mailer, codes_per_window=codes_per_window)
        self.now = now
        self.fetcher = fetcher
        # Local only: sends a new frost alert to the one phone in .env. See backend/whatsapp.py.
        self.phone = None
        self.phone_status = None
        self.guests = True  # demo sign-in without an account; see guest.py
        self.plant = None  # plant_check.PlantChecker when a Gemini key is set

    def stamp(self):
        """The API clock as a UTC timestamp (alerts and follow-up use it, so tests can move time)."""
        return self.now().astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")

    # ---------- settings ----------
    def settings(self):
        row = self.store.get("LIVE#SETTINGS", "global") or {}
        return {**notify.DEFAULTS, **{k: row[k] for k in notify.DEFAULTS if k in row},
                "revision": row.get("revision", 0), "updated_at": row.get("updated_at"),
                "updated_by": row.get("updated_by")}

    def r_settings(self, method, rest, user, body, query):
        self.staff(user)
        self.consented(user)
        if rest:
            raise LiveProblem(404, "NOT_FOUND", "Unknown route.")
        if method == "GET":
            return 200, {"settings": self.settings(), "email": self.auth.mailer.kind}
        if method != "PUT":
            raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Use GET or PUT.")
        self.admin(user)
        only(body, (*notify.DEFAULTS, "revision"), ("revision",))
        current = self.settings()
        changes = {}
        for key in ("email_alerts", "paused"):
            if key in body:
                if not isinstance(body[key], bool):
                    bad(f"{key} must be true or false.")
                changes[key] = body[key]
        for key, (low, high) in notify.LIMITS.items():
            if key in body:
                changes[key] = int(number(body, key, low, high, whole=True))
        if "paused_reason" in body:
            changes["paused_reason"] = text(body, "paused_reason", 0, 200, required=False) or ""
        merged = {**current, **changes}
        if merged["coordinator_minutes"] <= merged["reminder_minutes"]:
            bad("Tell the coordinator later than the farmer's reminder.")
        record = {k: merged[k] for k in notify.DEFAULTS}
        saved = self.save("SETTINGS", "global", {**record, "updated_by": user["user_id"]}, body["revision"])
        self.audit(user, "settings.update", "global", {"changed": sorted(changes)})
        return 200, {"settings": {**record, "revision": saved["revision"], "updated_at": saved["updated_at"],
                                  "updated_by": user["user_id"]}}

    def tell(self, user, kind, farm, alert, settings, **extra):
        """Email one person about an alert, unless sending is paused or off. Returns True if sent."""
        if settings["paused"] or not settings["email_alerts"] or not user or user["status"] != "active":
            return False
        subject, body, html = notify.alert_email(kind, user.get("language", "hi"), farm, alert, **extra)
        try:
            self.auth.mailer.send_notice(user["email"], subject, body, html=html)
        except Exception as error:  # one failed email must not stop the night's checks
            self.audit(None, "email.failed", farm["farm_id"], {"kind": kind, "error": type(error).__name__})
            return False
        return True

    def post(self, user, kind, farm, alert, settings, email=True, **extra):
        """Put a message in the person's in-app inbox (always), then email it if settings allow.
        Returns True if the email went out."""
        if not user or user["status"] != "active":
            return False
        # Stored in both languages, so the message follows the app's language switch.
        text = {}
        for lang in LANGS:
            subject, body = notify.alert_message(kind, lang, farm, alert, **extra)
            text[lang] = {"subject": subject, "body": body}
        own = text[user.get("language", "hi")]
        at = self.stamp()
        message_id = new_id("m")
        record = {"pk": "LIVE#INBOX#" + user["user_id"], "sk": f"{at}#{message_id}", "message_id": message_id,
                  "kind": kind, "farm_id": farm["farm_id"], "farm_name": farm["name"],
                  "night": night_key(self.now()), "subject": own["subject"], "body": own["body"], "text": text,
                  "simulated": bool(alert.get("simulated")), "created_at": at, "read_at": None}
        emailed = email and self.tell(user, kind, farm, alert, settings, **extra)
        self.store.put({**record, "emailed": bool(emailed)})
        return emailed

    def inbox(self, user):
        return sorted(self.store.query("LIVE#INBOX#" + user["user_id"]), key=lambda r: r["sk"], reverse=True)

    def r_messages(self, method, rest, user, body, query):
        self.consented(user)
        rows = self.inbox(user)
        if rest == [] and method == "GET":
            return 200, {"messages": [self.public(r) for r in rows[:50]],
                         "unread": sum(1 for r in rows if not r["read_at"])}
        if len(rest) == 2 and rest[1] == "read" and method == "PUT":
            row = next((r for r in rows if r["message_id"] == rest[0]), None)
            if not row:
                raise LiveProblem(404, "NOT_FOUND", "Unknown message.")
            if not row["read_at"]:
                row["read_at"] = self.stamp()
                self.store.put(row)
                # Reading tonight's alert or reminder counts as opening the alert.
                if row["kind"] in ("alert", "reminder") and row["night"] == night_key(self.now()):
                    self.open_alert(user, row["farm_id"])
            return 200, {"message": self.public(row)}
        raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")

    def open_alert(self, user, farm_id):
        night = night_key(self.now())
        row = self.store.get("LIVE#NIGHT#" + night, farm_id)
        if not row or not row.get("alert"):
            return None
        if not row["alert"].get("opened_at"):
            row["alert"]["opened_at"] = utc_now()
            self.store.put(row)
            self.audit(user, "alert.opened", farm_id, {"night": night})
        return row["alert"]

    def follow_up(self):
        """Remind farmers who have not opened tonight's alert, then flag them to their coordinators."""
        settings, now = self.settings(), self.now()
        night = night_key(now)
        users = {u["user_id"]: u for u in self.rows("USERS")}
        villages = {v["village_id"]: v for v in self.rows("VILLAGES")}
        done = []
        for row in self.store.query("LIVE#NIGHT#" + night):
            alert = row.get("alert")
            if not alert or alert.get("status") != "active" or alert.get("opened_at"):
                continue
            farm = self.store.get("LIVE#FARMS", row["farm_id"])
            if not farm or farm["status"] != "active":
                continue
            age = notify.minutes_since(alert["created_at"], now)
            changed = False
            if age >= settings["reminder_minutes"] and not alert.get("reminded_at"):
                owner = users.get(farm["owner_id"])
                if owner and owner["status"] == "active":
                    emailed = self.post(owner, "reminder", farm, alert, settings,
                                        tasks=(row.get("result") or {}).get("tasks"))
                    alert["reminded_at"] = self.stamp()  # in the app always; by email only if allowed
                    self.audit(None, "alert.reminded", farm["farm_id"], {"night": night, "emailed": emailed})
                    changed = True
            if age >= settings["coordinator_minutes"] and not alert.get("escalated_at"):
                alert["escalated_at"] = self.stamp()  # shows on the board even while emails are paused
                farmer = users.get(farm["owner_id"], {}).get("name", "")
                village = villages.get(farm["village_id"], {}).get("name", "")
                told = [u["user_id"] for u in users.values() if u["role"] == "coordinator"
                        and farm["village_id"] in u.get("village_ids", [])
                        and self.post(u, "coordinator", farm, alert, settings, farmer=farmer, village=village,
                                      tasks=(row.get("result") or {}).get("tasks"))]
                alert["coordinators_told"] = len(told)
                self.audit(None, "alert.escalated", farm["farm_id"], {"night": night, "told": len(told)})
                changed = True
            if changed:
                self.store.put(row)
                done.append(farm["farm_id"])
        return done

    # ---------- records ----------
    def user_by_email(self, email):
        link = self.store.get("LIVE#EMAIL", email)
        return link and self.store.get("LIVE#USERS", link["user_id"])

    def rows(self, kind):
        return self.store.query("LIVE#" + kind)

    def one(self, kind, key):
        row = self.store.get("LIVE#" + kind, key)
        if not row:
            raise LiveProblem(404, "NOT_FOUND", "Unknown record.")
        return row

    def save(self, kind, key, record, expect):
        record = {**record, "pk": "LIVE#" + kind, "sk": key, "revision": (expect or 0) + 1,
                  "updated_at": utc_now()}
        try:
            self.store.put(record, expect=expect)
        except Conflict:
            raise LiveProblem(409, "STATE_CHANGED", "Someone changed this record. Reload and try again.") from None
        return record

    def audit(self, actor, action, target, detail=None):
        at = utc_now()
        self.store.put({"pk": "LIVE#AUDIT", "sk": f"{at}#{secrets.token_hex(3)}", "at": at,
                        "actor": actor["user_id"] if actor else "system",
                        "actor_email": actor["email"] if actor else None,
                        "action": action, "target": target, "detail": detail or {}})

    @staticmethod
    def public(row):
        return {k: v for k, v in row.items() if k not in ("pk", "sk")}

    # ---------- scope ----------
    def villages_of(self, user):
        if user["role"] == "admin":
            return {v["village_id"] for v in self.rows("VILLAGES")}
        return set(user.get("village_ids", []))

    def can_see_farm(self, user, farm):
        if user["role"] == "farmer":
            return farm["owner_id"] == user["user_id"]
        return farm["village_id"] in self.villages_of(user)

    def farm_for(self, user, farm_id):
        farm = self.one("FARMS", farm_id)
        if not self.can_see_farm(user, farm):
            raise LiveProblem(404, "NOT_FOUND", "Unknown record.")
        return farm

    def staff(self, user):
        if user["role"] not in ("admin", "coordinator"):
            forbid()

    def admin(self, user):
        if user["role"] != "admin":
            forbid("Admins only.")

    def consented(self, user):
        if user.get("consent", {}).get("version") != CONSENT_VERSION:
            raise LiveProblem(409, "CONSENT_REQUIRED", "Accept the data notice first.")

    # ---------- bootstrap ----------
    def bootstrap_admin(self, email, name):
        """One-time command-line setup of the first admin. Refuses once any user exists."""
        if self.rows("USERS"):
            raise LiveProblem(409, "ALREADY_SET_UP", "Users already exist. Invite people from the admin panel.")
        return self._create_user(None, {"email": email, "name": name, "role": "admin", "village_ids": []})

    def _create_user(self, actor, body, status="active", extra=None):
        email = normal_email(body.get("email"))
        if self.store.get("LIVE#EMAIL", email):
            raise LiveProblem(409, "EMAIL_TAKEN", "Someone already uses this email.")
        role = body.get("role")
        if role not in ROLES:
            bad("role must be admin, coordinator or farmer.")
        villages = body.get("village_ids", [])
        if not isinstance(villages, list) or any(not isinstance(v, str) for v in villages):
            bad("village_ids must be a list.")
        known = {v["village_id"] for v in self.rows("VILLAGES")}
        if set(villages) - known:
            bad("Unknown village.")
        if role != "admin" and not villages:
            bad("Choose at least one village.")
        user_id = new_id("u")
        record = {"user_id": user_id, "email": email, "name": text(body, "name"), "role": role,
                  "village_ids": sorted(set(villages)), "language": body.get("language", "hi"),
                  "status": status, "created_at": utc_now(), "consent": {}, **(extra or {})}
        if record["language"] not in LANGS:
            bad("language must be hi or en.")
        try:
            self.store.put({"pk": "LIVE#EMAIL", "sk": email, "user_id": user_id}, expect=0)
        except Conflict:
            raise LiveProblem(409, "EMAIL_TAKEN", "Someone already uses this email.") from None
        saved = self.save("USERS", user_id, record, 0)
        self.audit(actor, "user.register" if status == "pending" else "user.create", user_id,
                   {"role": role, "village_ids": record["village_ids"]})
        return self.public(saved)

    # ---------- routing ----------
    def handle(self, method, path, authorization, body):
        try:
            return self._route(method, path, authorization, body or {})
        except AuthError as error:
            return error.status, {"error": {"code": error.code, "message": str(error), "retryable": False}}
        except LiveProblem as problem:
            return problem.status, problem.body
        except ValueError as error:
            return 400, {"error": {"code": "INVALID_INPUT", "message": str(error), "retryable": False}}

    def _route(self, method, path, authorization, body):
        url = urlsplit(path)
        parts = url.path.strip("/").split("/")[1:]  # drop "v2"
        query = {k: v[-1] for k, v in parse_qs(url.query).items()}
        if parts == ["auth", "guest"] and method == "POST":
            only(body, ("role", "language"), ("role",))
            if not self.guests:
                raise LiveProblem(404, "NOT_FOUND", "Unknown route.")
            if body["role"] not in ("admin", "farmer"):
                bad("Choose admin or farmer.")
            if body.get("language", "en") not in LANGS:
                bad("language must be hi or en.")
            return 201, guest.enter(self, body["role"], body.get("language", "en"), authorization)
        visitor = guest.find(self, authorization) if self.guests else None
        if visitor:  # from here on only the visitor's own copy is reachable
            if visitor[0] is None:
                raise LiveProblem(401, "UNAUTHENTICATED", "This demo has ended. Start a new one.")
            return visitor[0]._route(method, path, visitor[2], body)
        if parts[:1] == ["auth"]:
            return self._auth(method, parts[1:], authorization, body)
        if parts == ["public", "villages"] and method == "GET":
            # Names only, so a farmer can choose a village when registering.
            return 200, {"villages": [{"village_id": v["village_id"], "name": v["name"], "district": v["district"],
                                       "state": v["state"]} for v in self.rows("VILLAGES")],
                         "consent_version": CONSENT_VERSION}
        session = self.auth.session(authorization)
        user = session and self.store.get("LIVE#USERS", session["user_id"])
        if not user or user["status"] not in ("active", "pending"):
            raise LiveProblem(401, "UNAUTHENTICATED", "Sign in again.")
        own = (parts == ["me"] and method == "GET") or (parts == ["me", "export"] and method == "GET") \
            or (parts == ["me", "delete"] and method == "POST")
        if user["status"] == "pending" and not own:
            raise LiveProblem(403, "PENDING_APPROVAL", "Your registration is waiting for approval.")
        if parts == ["me", "role"] and method == "PUT":
            return self.switch_role(session, user, body)
        if user["role"] == "admin" and self.store.get("LIVE#FARMER_MODE", session["sk"]):
            if parts[:1] == ["me"] and method != "GET":
                if parts == ["me", "delete"]:
                    forbid("Switch to admin to delete the entire account.")
                # Profile writes must always use the permanent identity.
                status, result = self.r_me(method, parts[1:], user, body, query)
                return status, {"user": self.farmer_view(result["user"])}
            if parts != ["me", "export"]:
                user = self.farmer_view(user)
        name = parts[0] if parts else ""
        handler = getattr(self, "r_" + name.replace("-", "_"), None)
        if handler is None:
            raise LiveProblem(404, "NOT_FOUND", "Unknown route.")
        return handler(method, parts[1:], user, body, query)

    def _auth(self, method, rest, authorization, body):
        if method != "POST":
            raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Use POST.")
        if rest == ["code"]:
            only(body, ("email",), ("email",))
            self.auth.request_code(body["email"], self.may_sign_in)
            return 202, {"sent": True, "message": "If this email is registered, a code is on its way."}
        if rest == ["register"]:
            return self.register(body)
        if rest == ["verify"]:
            only(body, ("email", "code"), ("email", "code"))
            token, user = self.auth.verify(body["email"], body["code"], self.finish_sign_in)
            self.audit(user, "auth.sign_in", user["user_id"])
            return 200, {"token": token, "user": self.public(user)}
        if rest == ["sign-out"]:
            self.auth.sign_out(authorization)
            return 200, {"signed_out": True}
        raise LiveProblem(404, "NOT_FOUND", "Unknown route.")

    # ---------- self-registration ----------
    def may_sign_in(self, email):
        user = self.user_by_email(email)
        if user:
            return user["status"] in ("active", "pending")
        return bool(self.store.get("LIVE#SIGNUP", email))

    def finish_sign_in(self, email):
        """After a correct code: the existing user, or a new pending farmer from a registration."""
        user = self.user_by_email(email)
        if user:
            return user if user["status"] in ("active", "pending") else None
        signup = self.store.get("LIVE#SIGNUP", email)
        if not signup:
            return None
        if sum(u["status"] == "pending" for u in self.rows("USERS")) >= MAX_PENDING:
            raise LiveProblem(503, "TOO_MANY_REQUESTS", "Too many registrations are waiting. Try again later.")
        if signup["village_id"] not in {v["village_id"] for v in self.rows("VILLAGES")}:
            return None
        user = self._create_user(None, {"email": email, "name": signup["name"], "role": "farmer",
                                        "village_ids": [signup["village_id"]], "language": signup["language"]},
                                 status="pending", extra={"source": "self", "requested_at": utc_now(),
                                                          "consent": signup["consent"]})
        self.store.delete("LIVE#SIGNUP", email)
        return self.store.get("LIVE#USERS", user["user_id"])

    def register(self, body):
        """A farmer asks to join a village. Same answer for known and new emails."""
        only(body, ("email", "name", "village_id", "language", "consent_version"),
             ("email", "name", "village_id", "language", "consent_version"))
        email = normal_email(body["email"])
        name = text(body, "name")
        if body["language"] not in LANGS:
            bad("language must be hi or en.")
        if body["consent_version"] != CONSENT_VERSION:
            bad("Accept the current data notice.")
        self.one("VILLAGES", body["village_id"])
        if not self.user_by_email(email):
            if len(self.store.query("LIVE#SIGNUP")) >= MAX_OPEN_SIGNUPS:
                raise LiveProblem(503, "TOO_MANY_REQUESTS", "Too many registrations right now. Try again later.")
            # Storage expiry is in real time, like sign-in codes and sessions.
            self.store.put({"pk": "LIVE#SIGNUP", "sk": email, "name": name, "village_id": body["village_id"],
                            "language": body["language"], "expires_at": int(time.time() + SIGNUP_TTL),
                            "consent": {"version": CONSENT_VERSION, "at": utc_now()}})
        self.auth.request_code(email, self.may_sign_in)
        return 202, {"sent": True, "message": "Check your email for a 6-digit code to confirm it is yours."}

    # ---------- /v2/me ----------
    @staticmethod
    def farmer_view(user):
        return {**user, "role": "farmer", "can_switch_back": True,
                "village_ids": user.get("farmer_village_ids", [])}

    def switch_role(self, session, user, body):
        """An active admin can enrol themselves and change only this session's view."""
        self.admin(user)
        self.consented(user)
        only(body, ("role", "village_id"), ("role",))
        if body["role"] == "admin":
            self.store.delete("LIVE#FARMER_MODE", session["sk"])
        elif body["role"] == "farmer":
            villages = user.get("farmer_village_ids", [])
            if "village_id" in body:
                village = text(body, "village_id")
                self.one("VILLAGES", village)
                if village not in villages:
                    user = self.save("USERS", user["user_id"],
                                     {**user, "farmer_village_ids": villages + [village]}, user["revision"])
                    self.audit(user, "farmer.enrol", user["user_id"], {"village_id": village})
            elif not villages:
                bad("Choose a village to start farming.")
            self.store.put({"pk": "LIVE#FARMER_MODE", "sk": session["sk"],
                            "expires_at": session["expires_at"]})
            user = self.farmer_view(user)
        else:
            bad("Choose admin or farmer.")
        self.audit(user, "role.switch", user["user_id"], {"role": user["role"]})
        return 200, {"user": self.public(user)}

    @staticmethod
    def eligible_owner(owner, village):
        if owner["role"] == "admin":
            return village in owner.get("farmer_village_ids", [])
        return owner["role"] == "farmer" and village in owner["village_ids"]

    def r_me(self, method, rest, user, body, query):
        if rest == [] and method == "GET":
            return 200, {"user": self.public(user), "consent_version": CONSENT_VERSION}
        if rest == [] and method == "PUT":
            only(body, ("revision", "name", "language"), ("revision",))
            changes = {}
            if "name" in body:
                changes["name"] = text(body, "name")
            if "language" in body:
                if body["language"] not in LANGS:
                    bad("language must be hi or en.")
                changes["language"] = body["language"]
            saved = self.save("USERS", user["user_id"], {**user, **changes}, body["revision"])
            return 200, {"user": self.public(saved)}
        if rest == ["export"] and method == "GET":
            return 200, self.export(user)
        if rest == ["delete"] and method == "POST":
            only(body, ("confirm_email",), ("confirm_email",))
            if normal_email(body["confirm_email"]) != user["email"]:
                bad("Type your own email to confirm.")
            return 200, self.erase(user, user)
        if rest == ["consent"] and method == "PUT":
            only(body, ("version",), ("version",))
            if body["version"] != CONSENT_VERSION:
                bad("Accept the current notice.")
            consent = {"version": CONSENT_VERSION, "at": utc_now()}
            saved = self.save("USERS", user["user_id"], {**user, "consent": consent}, user["revision"])
            self.audit(user, "user.consent", user["user_id"], consent)
            return 200, {"user": self.public(saved)}
        raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")

    def invite(self, actor, target):
        """Email someone their invitation. The account exists either way, so the answer says plainly
        whether the email went out, and carries the text for the admin to pass on by hand."""
        names = {v["village_id"]: v["name"] for v in self.rows("VILLAGES")}
        subject, body, html = notify.invite_message(target, actor["name"],
                                                    [names[v] for v in target["village_ids"] if v in names])
        error = None
        try:
            self.auth.mailer.send_notice(target["email"], subject, body, html=html)
        except Exception as problem:  # for example an address SES may not send to yet
            error = type(problem).__name__
        target = self.one("USERS", target["user_id"])  # sending takes a moment; keep any change made meanwhile
        saved = self.save("USERS", target["user_id"], {**target, "invited_at": self.stamp(),
                                                       "invite_emailed": error is None}, target["revision"])
        self.audit(actor, "user.invite", target["user_id"], {"emailed": error is None, **({"error": error} if error else {})})
        return {"user": self.public(saved), "invite": {"emailed": error is None, "printed": self.auth.mailer.kind == "console", "off": self.auth.mailer.kind == "off",
                                                       "subject": subject, "text": body}}

    # ---------- /v2/users ----------
    def r_users(self, method, rest, user, body, query):
        self.staff(user)
        self.consented(user)
        mine = self.villages_of(user)
        if rest == [] and method == "GET":
            rows = [self.public(u) for u in self.rows("USERS")
                    if user["role"] == "admin" or (u["role"] == "farmer" and set(u["village_ids"]) & mine)
                    or u["user_id"] == user["user_id"]]
            return 200, {"users": rows}
        if rest == [] and method == "POST":
            only(body, ("email", "name", "role", "village_ids", "language"), ("email", "name", "role"))
            if user["role"] == "coordinator" and (body["role"] != "farmer"
                                                 or not set(body.get("village_ids", [])) <= mine):
                forbid("Coordinators can invite farmers to their own villages.")
            created = self._create_user(user, body)
            return 201, self.invite(user, self.one("USERS", created["user_id"]))
        if len(rest) == 2 and rest[1] == "invite" and method == "POST":
            target = self.one("USERS", rest[0])
            if user["role"] == "coordinator" and (target["role"] != "farmer" or not set(target["village_ids"]) & mine):
                forbid("Coordinators can invite farmers to their own villages.")
            if target["status"] != "active" or target.get("consent", {}).get("version"):
                bad("Only someone who has not signed in yet can be invited again.")
            last = target.get("invited_at")
            if last and target.get("invite_emailed") and notify.minutes_since(last, self.now()) < INVITE_GAP_MINUTES:
                raise LiveProblem(429, "TOO_SOON", f"An invitation was just sent. Wait {INVITE_GAP_MINUTES} minutes.")
            return 200, self.invite(user, target)
        if len(rest) == 1 and method == "PUT":
            target = self.one("USERS", rest[0])
            only(body, ("revision", "name", "role", "village_ids", "status", "language"), ("revision",))
            if user["role"] == "coordinator" and (target["role"] != "farmer"
                                                 or not set(target["village_ids"]) & mine
                                                 or "role" in body
                                                 or not set(body.get("village_ids", target["village_ids"])) <= mine):
                forbid("Coordinators can edit farmers in their own villages.")
            changes = {}
            if "name" in body:
                changes["name"] = text(body, "name")
            if "role" in body:
                if body["role"] not in ROLES:
                    bad("Unknown role.")
                changes["role"] = body["role"]
            if "village_ids" in body:
                known = {v["village_id"] for v in self.rows("VILLAGES")}
                if not isinstance(body["village_ids"], list) or set(body["village_ids"]) - known:
                    bad("Unknown village.")
                changes["village_ids"] = sorted(set(body["village_ids"]))
            if "status" in body:
                allowed = {"pending": ("active", "rejected"), "active": ("disabled",),
                           "disabled": ("active",), "rejected": ("active",)}[target["status"]]
                if body["status"] != target["status"] and body["status"] not in allowed:
                    bad(f"A {target['status']} account can become: {', '.join(allowed)}.")
                if target["user_id"] == user["user_id"]:
                    bad("You cannot change your own status.")
                changes["status"] = body["status"]
            if "language" in body:
                if body["language"] not in LANGS:
                    bad("language must be hi or en.")
                changes["language"] = body["language"]
            merged = {**target, **changes}
            if merged["role"] != "admin" and not merged["village_ids"]:
                bad("Choose at least one village.")
            if target["role"] == "admin" and (merged["role"] != "admin" or merged["status"] != "active"):
                admins = [u for u in self.rows("USERS") if u["role"] == "admin" and u["status"] == "active"]
                if len(admins) <= 1:
                    bad("Keep at least one active admin.")
            if target["status"] == "pending" and merged["status"] == "active":
                merged["approved_by"], merged["approved_at"] = user["user_id"], utc_now()
            saved = self.save("USERS", target["user_id"], merged, body["revision"])
            action = {("pending", "active"): "user.approve", ("pending", "rejected"): "user.reject"}.get(
                (target["status"], merged["status"]), "user.update")
            self.audit(user, action, target["user_id"], changes)
            return 200, {"user": self.public(saved)}
        if len(rest) == 1 and method == "DELETE":
            self.admin(user)
            return 200, self.erase(user, self.one("USERS", rest[0]))
        raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")

    # ---------- privacy: export and erase ----------
    def nights_of(self, farm):
        """Night rows for one farm, from the day before it was created to today."""
        today = self.now().date()
        created = date.fromisoformat((farm.get("created_at") or farm.get("updated_at") or utc_now())[:10])
        start = max(min(created, today) - timedelta(days=1), today - timedelta(days=400))
        rows, day = [], start
        while day <= today:
            row = self.store.get(f"LIVE#NIGHT#{day.isoformat()}", farm["farm_id"])
            if row:
                rows.append(row)
            day += timedelta(days=1)
        return rows

    def export(self, user):
        """Everything stored about one person, as JSON they can keep. Photos are listed; each downloads on its own."""
        farms = [f for f in self.rows("FARMS") if f["owner_id"] == user["user_id"]]
        ids = {user["user_id"], *(f["farm_id"] for f in farms)}
        self.audit(user, "user.export", user["user_id"])
        return {"generated_at": utc_now(), "notice_version": CONSENT_VERSION,
                "about": "Your Pehle live-mode data. Weather forecasts and crop rules are not personal and are not included.",
                "profile": self.public(user),
                "farms": [self.public(f) for f in farms],
                "photos": [self.public(p) for f in farms for p in self.store.query("LIVE#PHOTOS#" + f["farm_id"])],
                "nights": [{k: v for k, v in self.public(n).items() if k != "result"} | {
                    "at_risk": bool((n.get("result") or {}).get("at_risk"))} for f in farms for n in self.nights_of(f)],
                "work": [self.public(w) for w in self.store.query("LIVE#WORK#" + user["user_id"])],
                "messages": [self.public(m) for m in self.inbox(user)],
                "activity": [self.public(a) for a in self.store.query("LIVE#AUDIT")
                             if a["actor"] == user["user_id"] or a["target"] in ids]}

    def erase(self, actor, target):
        """Delete a person, their farms, photos and night records. Audit lines keep only an anonymous id."""
        if target["role"] == "admin" and target["status"] == "active":
            admins = [u for u in self.rows("USERS") if u["role"] == "admin" and u["status"] == "active"]
            if len(admins) <= 1:
                bad("Keep at least one active admin. Add another admin first.")
        uid = target["user_id"]
        farms = [f for f in self.rows("FARMS") if f["owner_id"] == uid]
        photos = 0
        for farm in farms:
            for photo in self.store.query("LIVE#PHOTOS#" + farm["farm_id"]):
                if self.photos:
                    self.photos.delete(farm["farm_id"], photo["photo_id"])
                self.store.delete(photo["pk"], photo["sk"])
                photos += 1
            for night in self.nights_of(farm):
                self.store.delete(night["pk"], night["sk"])
            self.store.delete("LIVE#FARMS", farm["farm_id"])
        for work in self.store.query("LIVE#WORK#" + uid):
            self.store.delete(work["pk"], work["sk"])
        for message in self.store.query("LIVE#INBOX#" + uid):
            self.store.delete(message["pk"], message["sk"])
        for session in self.store.query("LIVE#SESSION"):
            if session.get("user_id") == uid:
                self.store.delete(session["pk"], session["sk"])
        for kind in ("LIVE#LOGIN", "LIVE#SIGNUP", "LIVE#EMAIL"):
            self.store.delete(kind, target["email"])
        self.store.delete("LIVE#USERS", uid)
        farm_ids = {f["farm_id"] for f in farms}
        for row in self.store.query("LIVE#AUDIT"):
            change = {}
            if row["actor"] == uid or row.get("actor_email") == target["email"]:
                change.update(actor="deleted-user", actor_email=None)
            if row["target"] == uid:
                change["target"] = "deleted-user"
            elif row["target"] in farm_ids:
                change["target"] = "deleted-farm"
            if change:
                self.store.put({**row, **change})
        for row in self.store.query("LIVE#RULES") + [r for c in self.rows("RULES")
                                                      for r in self.store.query(f"LIVE#RULEVER#{c['crop']}#{c['stage']}")]:
            if row.get("updated_by") == uid:
                self.store.put({**row, "updated_by": "deleted-user", "updated_by_name": "Deleted user"})
        settings = self.store.get("LIVE#SETTINGS", "global")
        if settings and settings.get("updated_by") == uid:
            self.store.put({**settings, "updated_by": "deleted-user"})
        self_service = actor["user_id"] == uid
        self.audit(None if self_service else actor, "user.delete", "deleted-user",
                   {"by": "self" if self_service else "admin", "farms": len(farms), "photos": photos})
        return {"deleted": True, "farms": len(farms), "photos": photos}

    # ---------- /v2/villages ----------
    def r_villages(self, method, rest, user, body, query):
        self.consented(user)
        mine = self.villages_of(user)
        if rest == [] and method == "GET":
            if user["role"] == "farmer":
                farms = [f for f in self.rows("FARMS") if f["owner_id"] == user["user_id"]]
                mine = {f["village_id"] for f in farms} | set(user["village_ids"])
            return 200, {"villages": [self.public(v) for v in self.rows("VILLAGES") if v["village_id"] in mine]}
        self.admin(user)
        if rest == [] and method == "POST":
            only(body, ("name", "district", "state"), ("name", "district", "state"))
            village_id = new_id("v")
            saved = self.save("VILLAGES", village_id, {
                "village_id": village_id, "name": text(body, "name"),
                "district": text(body, "district"), "state": text(body, "state")}, 0)
            self.audit(user, "village.create", village_id)
            return 201, {"village": self.public(saved)}
        if len(rest) == 1 and method == "PUT":
            row = self.one("VILLAGES", rest[0])
            only(body, ("revision", "name", "district", "state"), ("revision",))
            changes = {k: text(body, k) for k in ("name", "district", "state") if k in body}
            saved = self.save("VILLAGES", row["village_id"], {**row, **changes}, body["revision"])
            self.audit(user, "village.update", row["village_id"], changes)
            return 200, {"village": self.public(saved)}
        raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")

    # ---------- /v2/zones ----------
    def _zone_body(self, body, partial=False):
        out = {}
        if "name" in body or not partial:
            out["name"] = text(body, "name")
        # India's bounding box, with a little margin. A typo should not fetch the wrong country.
        if "lat" in body or not partial:
            out["lat"] = round(number(body, "lat", 6.0, 37.5), 4)
        if "lon" in body or not partial:
            out["lon"] = round(number(body, "lon", 68.0, 97.5), 4)
        if "weather" in body:
            if body["weather"] not in practice.MODES:
                bad("weather must be real or practice.")
            out["weather"] = body["weather"]
        return out

    def r_zones(self, method, rest, user, body, query):
        self.consented(user)
        mine = self.villages_of(user)
        if rest == [] and method == "GET":
            if user["role"] == "farmer":
                zones = {f["zone_id"] for f in self.rows("FARMS") if f["owner_id"] == user["user_id"]}
                rows = [z for z in self.rows("ZONES") if z["zone_id"] in zones
                        or z["village_id"] in user["village_ids"]]
            else:
                rows = [z for z in self.rows("ZONES") if z["village_id"] in mine]
            return 200, {"zones": [self.zone_view(z) for z in rows]}
        if len(rest) == 2 and rest[1] == "refresh" and method == "POST":
            self.staff(user)
            zone = self.one("ZONES", rest[0])
            if zone["village_id"] not in mine:
                forbid()
            return 200, self.refresh(zone, actor=user, force=True)
        self.admin(user)
        if rest == [] and method == "POST":
            only(body, ("village_id", "name", "lat", "lon", "weather"), ("village_id", "name", "lat", "lon"))
            self.one("VILLAGES", body["village_id"])
            zone_id = new_id("z")
            saved = self.save("ZONES", zone_id, {"zone_id": zone_id, "village_id": body["village_id"],
                                                 **self._zone_body(body)}, 0)
            self.audit(user, "zone.create", zone_id)
            return 201, {"zone": self.zone_view(saved)}
        if len(rest) == 1 and method == "PUT":
            row = self.one("ZONES", rest[0])
            only(body, ("revision", "name", "lat", "lon", "weather"), ("revision",))
            changes = self._zone_body(body, partial=True)
            saved = self.save("ZONES", row["zone_id"], {**row, **changes}, body["revision"])
            self.audit(user, "zone.update", row["zone_id"], changes)
            result = None
            if changes.get("weather", row.get("weather", "real")) != row.get("weather", "real"):
                self.audit(user, "zone.weather", row["zone_id"], {"weather": changes["weather"]})
                result = self.refresh(saved, actor=user, force=True)  # farms see the switch at once
            return 200, {"zone": self.zone_view(saved), "refresh": result}
        raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")

    def captures(self, zone_id, night):
        return [c["snapshot"] for c in self.store.query("LIVE#CAPTURE#" + zone_id, night + "#")]

    def zone_view(self, zone):
        now = self.now()
        caps = self.captures(zone["zone_id"], night_key(now))
        status = self.store.get("LIVE#FETCH", zone["zone_id"]) or {}
        return {**self.public(zone), "weather": zone.get("weather", "real"), "forecast": {
            "night": night_key(now), "captures": len(caps),
            "latest_fetched_at": max((c["fetched_at"] for c in caps), default=None),
            "last_error": status.get("error"), "last_error_at": status.get("error_at")}}

    def refresh(self, zone, actor=None, force=False, check_farms=True):
        """Fetch one zone's forecast, store it, then re-check every farm in the zone."""
        now = self.now()
        night = night_key(now)
        if not force and not refresh_due(self.captures(zone["zone_id"], night), now):
            # A farmer-initiated fetch warms the cache without broadcasting. The
            # scheduled check must still evaluate the zone on its next tick.
            if check_farms and actor is None:
                for farm in self.rows("FARMS"):
                    if farm["zone_id"] == zone["zone_id"] and farm["status"] == "active":
                        self.check(farm)
            return {"zone_id": zone["zone_id"], "fetched": False, "reason": "recent"}
        try:
            fetcher = practice.practice_fetcher() if zone.get("weather") == "practice" else self.fetcher
            snapshot = fetch_forecast(zone, now, fetcher)
        except Exception as error:  # provider down, timeout or bad shape: keep the last good capture
            self.store.put({"pk": "LIVE#FETCH", "sk": zone["zone_id"], "error": type(error).__name__,
                            "error_at": utc_now()})
            self.audit(actor, "forecast.failed", zone["zone_id"], {"error": type(error).__name__})
            return {"zone_id": zone["zone_id"], "fetched": False, "reason": "provider_error",
                    "message": "The forecast provider did not answer. The last good forecast is kept."}
        self.store.put({"pk": "LIVE#CAPTURE#" + zone["zone_id"], "sk": f"{night}#{snapshot['fetched_at']}",
                        "snapshot": snapshot})
        self.store.put({"pk": "LIVE#FETCH", "sk": zone["zone_id"], "ok_at": snapshot["fetched_at"]})
        self.audit(actor, "forecast.fetched", zone["zone_id"], {"fetched_at": snapshot["fetched_at"]})
        if not check_farms:
            return {"fetched": True}
        checked = [self.check(f)["farm_id"] for f in self.rows("FARMS")
                   if f["zone_id"] == zone["zone_id"] and f["status"] == "active"]
        return {"zone_id": zone["zone_id"], "fetched": True, "fetched_at": snapshot["fetched_at"],
                "farms_checked": len(checked)}

    def refresh_all(self):
        return [self.refresh(z) for z in self.rows("ZONES")
                if any(f["zone_id"] == z["zone_id"] and f["status"] == "active" for f in self.rows("FARMS"))]

    # ---------- /v2/crops: damage thresholds, versioned ----------
    def rules(self):
        """crops.json with the admins' saved versions on top. Only thresholds and sources change."""
        merged = {key: dict(rule, version=0) for key, rule in crop_rules().items()}
        for row in self.rows("RULES"):
            key = (row["crop"], row["stage"])
            if key in merged:
                merged[key].update(damage_threshold_c=row["threshold_c"], source=row["source"],
                                   is_demo_placeholder=row["placeholder"], evidence=row["reason"],
                                   version=row["version"], updated_at=row["updated_at"])
        return merged

    def r_crops(self, method, rest, user, body, query):
        def view(key, r):
            return {"crop": key[0], "stage": key[1], "threshold_c": r["damage_threshold_c"],
                    "source": r.get("source"), "placeholder": bool(r.get("is_demo_placeholder")),
                    "evidence": r.get("evidence"), "version": r.get("version", 0),
                    "updated_at": r.get("updated_at"), "label": r.get("label")}
        rules = self.rules()
        if rest == [] and method == "GET":
            return 200, {"crops": [view(k, r) for k, r in sorted(rules.items())], "positions": list(POSITIONS)}
        if len(rest) < 2 or (rest[0], rest[1]) not in rules:
            raise LiveProblem(404, "NOT_FOUND", "Unknown crop and stage.")
        key = (rest[0], rest[1])
        if rest[2:] == ["history"] and method == "GET":
            self.staff(user)
            rows = self.store.query(f"LIVE#RULEVER#{key[0]}#{key[1]}")
            return 200, {"versions": [self.public(r) for r in reversed(rows)], "original": view(key, crop_rules()[key])}
        if rest[2:] == [] and method == "PUT":
            self.admin(user)
            self.consented(user)
            only(body, ("threshold_c", "source", "placeholder", "reason", "version"),
                 ("threshold_c", "source", "placeholder", "reason", "version"))
            threshold = round(float(number(body, "threshold_c", -10, 5)), 1)
            source = text(body, "source", 0, 300, required=True)
            if not isinstance(body["placeholder"], bool):
                bad("placeholder must be true or false.")
            if not body["placeholder"] and not re.fullmatch(r"https://\S+\.\S+", source):
                bad("A value marked as reviewed needs a source link (https://…). Otherwise keep it as a placeholder.")
            reason = text(body, "reason", 5, 300)
            current = rules[key]["version"]
            if body["version"] != current:
                raise LiveProblem(409, "STATE_CHANGED", "Someone changed this rule. Reload and try again.")
            version = current + 1
            record = {"crop": key[0], "stage": key[1], "threshold_c": threshold, "source": source,
                      "placeholder": body["placeholder"], "reason": reason, "version": version,
                      "previous_threshold_c": rules[key]["damage_threshold_c"],
                      "updated_at": utc_now(), "updated_by": user["user_id"], "updated_by_name": user["name"]}
            try:
                self.store.put({"pk": f"LIVE#RULEVER#{key[0]}#{key[1]}", "sk": f"v{version:05d}", **record}, expect=0)
            except Conflict:
                raise LiveProblem(409, "STATE_CHANGED", "Someone changed this rule. Reload and try again.") from None
            self.store.put({"pk": "LIVE#RULES", "sk": f"{key[0]}#{key[1]}", **record})
            self.audit(user, "rule.update", f"{key[0]}#{key[1]}",
                       {"version": version, "from_c": record["previous_threshold_c"], "to_c": threshold})
            return 200, {"crop": view(key, self.rules()[key])}
        raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")

    # ---------- /v2/farms ----------
    def _fields(self, rows):
        if not isinstance(rows, list) or not 1 <= len(rows) <= 10:
            bad("Add one to ten fields.")
        rules = crop_rules()
        out, seen = [], set()
        for i, row in enumerate(rows):
            if not isinstance(row, dict):
                bad("Each field must be an object.")
            only(row, ("field_id", "name", "crop", "stage", "position", "area_acres", "value_inr",
                       "action_costs"), ("name", "crop", "stage", "position", "area_acres", "value_inr"))
            field_id = row.get("field_id") or chr(ord("A") + i)
            if not re.fullmatch(r"[A-Za-z0-9]{1,8}", field_id) or field_id in seen:
                bad("Field ids must be short and unique.")
            seen.add(field_id)
            if (row["crop"], row["stage"]) not in rules:
                bad(f"Unknown crop and stage: {row['crop']} {row['stage']}.")
            if row["position"] not in POSITIONS:
                bad("position must be low, middle or high.")
            area = round(number(row, "area_acres", 0.05, 100), 2)
            costs = row.get("action_costs") or default_costs(area)
            if set(costs) != {"irrigate", "cover"}:
                bad("action_costs needs irrigate and cover.")
            for action in costs.values():
                if not isinstance(action, dict) or set(action) != {"cost_inr", "crew_h"}:
                    bad("Each action needs cost_inr and crew_h.")
                number(action, "cost_inr", 0, 1_000_000, whole=True)
                number(action, "crew_h", 1, 24, whole=True)
            out.append({"field_id": field_id, "name": text(row, "name", high=40), "crop": row["crop"],
                        "stage": row["stage"], "position": row["position"], "area_acres": area,
                        "value_inr": number(row, "value_inr", 0, 10_000_000, whole=True),
                        "action_costs": costs})
        return out

    def _resources(self, body):
        value = body.get("resources", {"crew_hours": 6, "pump_hours": 3})
        if not isinstance(value, dict) or set(value) != {"crew_hours", "pump_hours"}:
            bad("resources needs crew_hours and pump_hours.")
        return {k: number(value, k, 0, 24, whole=True) for k in ("crew_hours", "pump_hours")}

    def r_farms(self, method, rest, user, body, query):
        self.consented(user)
        if rest == [] and method == "GET":
            rows = [f for f in self.rows("FARMS") if self.can_see_farm(user, f)
                    and (f["status"] == "active" or user["role"] != "farmer")]
            return 200, {"farms": [self.public(f) for f in rows]}
        if rest == [] and method == "POST":
            if user["role"] == "farmer":
                # A farmer adds their own farm, in their own village, up to a small limit.
                only(body, ("name", "village_id", "zone_id", "fields", "resources"),
                     ("name", "village_id", "zone_id", "fields"))
                if body["village_id"] not in user["village_ids"]:
                    forbid("Choose your own village.")
                owned = [f for f in self.rows("FARMS") if f["owner_id"] == user["user_id"]]
                if len(owned) >= FARMS_PER_FARMER:
                    bad(f"You can add up to {FARMS_PER_FARMER} farms. Ask your coordinator for more.")
                body = {**body, "owner_id": user["user_id"]}
            else:
                only(body, ("name", "village_id", "zone_id", "owner_id", "fields", "resources"),
                     ("name", "village_id", "zone_id", "owner_id", "fields"))
            if body["village_id"] not in self.villages_of(user) and user["role"] != "farmer":
                forbid("Choose one of your villages.")
            zone = self.one("ZONES", body["zone_id"])
            if zone["village_id"] != body["village_id"]:
                bad("The zone is in another village.")
            owner = self.one("USERS", body["owner_id"])
            if not self.eligible_owner(owner, body["village_id"]):
                bad("The owner must be a farmer in this village.")
            farm_id = new_id("farm")
            saved = self.save("FARMS", farm_id, {
                "farm_id": farm_id, "name": text(body, "name"), "village_id": body["village_id"],
                "zone_id": body["zone_id"], "owner_id": owner["user_id"], "status": "active",
                "created_at": self.stamp(), "fields": self._fields(body["fields"]), "resources": self._resources(body)}, 0)
            self.audit(user, "farm.create", farm_id)
            return 201, {"farm": self.public(saved)}
        if not rest:
            raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")
        farm = self.farm_for(user, rest[0])
        if rest[1:] == ["forecast"] and method == "POST":
            if farm["owner_id"] != user["user_id"] or farm["status"] != "active":
                forbid()
            only(body, ())
            zone = self.one("ZONES", farm["zone_id"])
            now = self.now()
            caps = self.captures(farm["zone_id"], night_key(now))
            if caps and not refresh_due(caps, now):
                return 200, {"fetched": False, "reason": "recent"}
            # Limit retries even if the weather service fails.
            try:
                self.store.put({"pk": "LIVE#WEATHER_REQUEST", "sk": farm["zone_id"] + "#" + str(int(now.timestamp()) // 600),
                                "expires_at": int(time.time()) + 1200}, expect=0)
            except Conflict:
                raise LiveProblem(429, "RECENT_REQUEST", "Try again in ten minutes.") from None
            response = self.refresh(zone, actor=user, check_farms=False)
            if response.get("reason") == "provider_error":
                raise LiveProblem(503, "NO_FORECAST", "Weather service unavailable. Please try again later.")
            return 200, response
        if len(rest) >= 2 and rest[1] == "work":
            from .work import route
            return route(self, method, rest[2:], user, farm, body)
        if len(rest) == 3 and rest[1] == "what-if" and method == "GET":
            from .whatif import read
            return 200, read(self, farm, rest[2], query)
        if len(rest) >= 2 and rest[1] == "photos":
            return self.photo_route(method, rest[2:], user, farm, body, query)
        if len(rest) == 1 and method == "GET":
            return 200, {"farm": self.public(farm)}
        if len(rest) == 1 and method == "PUT":
            staff_fields = ("name", "zone_id", "owner_id", "status")
            only(body, ("revision", "fields", "resources") + staff_fields, ("revision",))
            if user["role"] == "farmer" and set(body) & set(staff_fields):
                forbid("Ask your coordinator to change the farm's name, place, owner or status.")
            changes = {}
            if "name" in body:
                changes["name"] = text(body, "name")
            if "zone_id" in body:
                if self.one("ZONES", body["zone_id"])["village_id"] != farm["village_id"]:
                    bad("The zone is in another village.")
                changes["zone_id"] = body["zone_id"]
            if "owner_id" in body:
                owner = self.one("USERS", body["owner_id"])
                if not self.eligible_owner(owner, farm["village_id"]):
                    bad("The owner must be a farmer in this village.")
                changes["owner_id"] = owner["user_id"]
            if "status" in body:
                if body["status"] not in ("active", "archived"):
                    bad("status must be active or archived.")
                changes["status"] = body["status"]
            if "fields" in body:
                changes["fields"] = self._fields(body["fields"])
            if "resources" in body:
                changes["resources"] = self._resources(body)
            saved = self.save("FARMS", farm["farm_id"], {**farm, **changes}, body["revision"])
            self.audit(user, "farm.update", farm["farm_id"], {"changed": sorted(changes)})
            return 200, {"farm": self.public(saved)}
        if len(rest) == 2 and rest[1] == "tonight" and method == "GET":
            result = self.check(farm)
            key = (result["alert"] or {}).get("phone_key")
            if key and self.phone_status and user["user_id"] == farm["owner_id"]:
                result["message"] = self.phone_status(key)
            return 200, result
        if rest[1:] == ["alert", "opened"] and method == "PUT":
            if user["user_id"] != farm["owner_id"]:
                forbid("Only the farmer can mark their alert as read.")
            alert = self.open_alert(user, farm["farm_id"])
            if alert is None:
                raise LiveProblem(409, "NO_ALERT", "There is no alert tonight.")
            for row in self.inbox(user):  # the matching messages count as read too
                if row["farm_id"] == farm["farm_id"] and row["night"] == night_key(self.now()) \
                        and row["kind"] in ("alert", "reminder") and not row["read_at"]:
                    self.store.put({**row, "read_at": self.stamp()})
            return 200, {"alert": alert}
        raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")

    # ---------- crop photos ----------
    def photo_route(self, method, rest, user, farm, body, query):
        if self.photos is None:
            raise LiveProblem(503, "PHOTOS_OFF", "Photo storage is not set up on this server.")
        pk = "LIVE#PHOTOS#" + farm["farm_id"]
        if rest == [] and method == "GET":
            rows = sorted(self.store.query(pk), key=lambda r: r["uploaded_at"], reverse=True)
            return 200, {"photos": [self.public(r) for r in rows], "limit": PHOTOS_PER_FARM}
        if rest == [] and method == "POST":
            if user["user_id"] != farm["owner_id"]:
                forbid("Only the farmer can add photos of their farm.")
            if set(query) - {"field_id", "caption"}:
                bad("Unknown photo option.")
            field_id = query.get("field_id") or None
            if field_id and field_id not in {f["field_id"] for f in farm["fields"]}:
                bad("Unknown field.")
            caption = query.get("caption", "").strip()
            if len(caption) > 120:
                bad("Keep the note under 120 characters.")
            if len(self.store.query(pk)) >= PHOTOS_PER_FARM:
                bad(f"A farm can have up to {PHOTOS_PER_FARM} photos. Delete an old one first.")
            try:
                data, width, height = clean_jpeg(body if isinstance(body, (bytes, bytearray)) else b"")
            except PhotoError as error:
                bad(str(error))
            photo_id = new_id("p")
            self.photos.put(farm["farm_id"], photo_id, data)
            record = {"pk": pk, "sk": photo_id, "photo_id": photo_id, "farm_id": farm["farm_id"],
                      "field_id": field_id, "caption": caption, "width": width, "height": height,
                      "bytes": len(data), "uploaded_by": user["user_id"], "uploaded_at": utc_now()}
            self.store.put(record, expect=0)
            self.audit(user, "photo.add", farm["farm_id"], {"photo_id": photo_id, "field_id": field_id})
            return 201, {"photo": self.public(record)}
        if len(rest) == 1:
            row = self.store.get(pk, rest[0])
            if not row:
                raise LiveProblem(404, "NOT_FOUND", "Unknown photo.")
            if method == "GET":
                data = self.photos.get(farm["farm_id"], row["photo_id"])
                if data is None:
                    raise LiveProblem(404, "NOT_FOUND", "Unknown photo.")
                return 200, Binary(data, "image/jpeg")
            if method == "DELETE":
                if user["user_id"] != farm["owner_id"] and user["role"] == "farmer":
                    forbid()
                self.photos.delete(farm["farm_id"], row["photo_id"])
                self.store.delete(pk, row["photo_id"])
                self.audit(user, "photo.delete", farm["farm_id"], {"photo_id": row["photo_id"]})
                return 200, {"deleted": row["photo_id"]}
        raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")

    def check(self, farm):
        """Run tonight's check. One alert record per farm and night: updated while the risk lasts, new if it returns."""
        now = self.now()
        night = night_key(now)
        result = tonight(farm, self.captures(farm["zone_id"], night), now, self.rules())
        row = self.store.get("LIVE#NIGHT#" + night, farm["farm_id"]) or {
            "pk": "LIVE#NIGHT#" + night, "sk": farm["farm_id"], "farm_id": farm["farm_id"],
            "village_id": farm["village_id"], "night": night, "alert": None}
        alert = row.get("alert")
        if result.get("at_risk"):
            first = min(w["from"] for f in result["fields"] for w in f["frost_windows"])
            risky = [f["name"] for f in result["fields"] if f["at_risk"]]
            # Risk that comes back after clearing is a new warning: unread again, told again, with its own reminder.
            rising = not alert or alert.get("status") == "cleared"
            if rising:
                times = (alert or {}).get("times", 1 if alert else 0) + 1
                alert = {"created_at": self.stamp(), "opened_at": None, "channel": "in_app", "times": times}
                self.audit(None, "alert.created", farm["farm_id"], {"night": night, "times": times})
            alert.update(status="active", simulated=result["simulated"], source=result.get("forecast_source"),
                         first_frost=first, fields=risky,
                         updated_at=self.stamp(), forecast_fetched_at=result["forecast_fetched_at"])
            if rising:
                owner = self.store.get("LIVE#USERS", farm["owner_id"])
                # Practice alerts are switched on by hand, so each one is emailed. The app message is never limited.
                email = result["simulated"] or alert["times"] <= ALERT_EMAILS_PER_NIGHT
                if self.post(owner, "alert", farm, alert, self.settings(), email=email, tasks=result.get("tasks")):
                    alert["emailed_at"] = self.stamp()
                    alert["channel"] = "in_app+email"
                self.call_phone(farm, alert, result.get("tasks"))
        elif alert and alert.get("status") == "active" and result["status"] == "ok":
            alert.update(status="cleared", updated_at=self.stamp())
            # Good news goes to the inbox only; no email.
            self.post(self.store.get("LIVE#USERS", farm["owner_id"]), "cleared", farm, alert, self.settings(),
                      email=False)
        row.update(alert=alert, result=result, checked_at=utc_now(), village_id=farm["village_id"])
        self.store.put(row)
        return {**result, "alert": alert}

    def call_phone(self, farm, alert, tasks):
        """One phone message when frost risk starts, or comes back. The pause switch stops it too."""
        owner = self.phone and self.store.get("LIVE#USERS", farm["owner_id"])
        if not owner or owner["status"] != "active" or self.settings()["paused"]:
            return
        subject, body = notify.alert_message("alert", owner.get("language", "hi"), farm, alert, tasks=tasks)
        alert["phone_key"] = f"live/{farm['farm_id']}/{alert['updated_at']}"
        self.phone(alert["phone_key"], f"*{subject}*\n\n{body}")

    # ---------- /v2/plant-check ----------
    def r_plant_check(self, method, rest, user, body, query):
        """One photo of a sick plant, answered by AI. Nothing is stored and no plan changes."""
        self.consented(user)
        if rest or method not in ("GET", "POST"):
            raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Unsupported method.")
        if method == "GET":
            return 200, {"on": self.plant is not None}
        if self.plant is None:
            raise LiveProblem(503, "AI_OFF", "The plant photo helper is not set up on this server.")
        hour = int(self.now().timestamp()) // 3600
        pk, sk = "LIVE#PLANT_USE", f"{user['user_id']}#{hour}"
        used = (self.store.get(pk, sk) or {}).get("count", 0)
        if used >= PLANT_PER_HOUR:
            raise LiveProblem(429, "AI_LIMIT", "You have asked many times this hour. Try again later.")
        self.store.put({"pk": pk, "sk": sk, "count": used + 1, "expires_at": int(time.time()) + 7200})
        from plant_check import PlantError
        try:
            return 200, self.plant.check(body)
        except PlantError as error:
            raise LiveProblem(error.status, error.code, str(error)) from None

    # ---------- /v2/board ----------
    def r_board(self, method, rest, user, body, query):
        self.staff(user)
        self.consented(user)
        if method != "GET" or rest:
            raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Use GET.")
        mine = self.villages_of(user)
        night = night_key(self.now())
        nights = {r["farm_id"]: r for r in self.store.query("LIVE#NIGHT#" + night)}
        users = {u["user_id"]: u for u in self.rows("USERS")}
        farms = []
        for farm in self.rows("FARMS"):
            if farm["village_id"] not in mine or farm["status"] != "active":
                continue
            row = nights.get(farm["farm_id"], {})
            result, alert = row.get("result") or {}, row.get("alert")
            farms.append({"farm_id": farm["farm_id"], "name": farm["name"], "village_id": farm["village_id"],
                          "zone_id": farm["zone_id"], "owner": users.get(farm["owner_id"], {}).get("name"),
                          "checked_at": row.get("checked_at"), "status": result.get("status", "not_checked"),
                          "at_risk": bool(result.get("at_risk")), "stale": bool(result.get("stale")),
                          "forecast_fetched_at": result.get("forecast_fetched_at"),
                          "simulated": bool(result.get("simulated")),
                          "alert": alert})
        counts = {"farms": len(farms), "at_risk": sum(f["at_risk"] for f in farms),
                  "alerts": sum(bool(f["alert"]) and f["alert"]["status"] == "active" for f in farms),
                  "opened": sum(bool(f["alert"] and f["alert"].get("opened_at")) for f in farms),
                  "not_checked": sum(f["status"] == "not_checked" for f in farms),
                  "needs_call": sum(bool(f["alert"] and f["alert"]["status"] == "active"
                                         and f["alert"].get("escalated_at") and not f["alert"].get("opened_at"))
                                    for f in farms),
                  "requests": sum(u["status"] == "pending" and u["role"] == "farmer"
                                  and bool(set(u["village_ids"]) & mine) for u in users.values())}
        settings = self.settings()
        return 200, {"night": night, "as_of": self.now().isoformat(), "counts": counts, "farms": farms,
                     "sending": {"paused": settings["paused"], "paused_reason": settings["paused_reason"],
                                 "email_alerts": settings["email_alerts"], "email": self.auth.mailer.kind}}

    # ---------- /v2/audit ----------
    def r_audit(self, method, rest, user, body, query):
        self.admin(user)
        if method != "GET" or rest:
            raise LiveProblem(405, "METHOD_NOT_ALLOWED", "Use GET.")
        rows = self.store.query("LIVE#AUDIT")[-200:]
        return 200, {"events": [self.public(r) for r in reversed(rows)]}

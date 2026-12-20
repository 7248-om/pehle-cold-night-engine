"""Demo sign-in without an account: each visitor gets a private copy with made-up people.

A copy is the normal live API on a store that can only see its own keys (GUEST#<id>#...), so nothing a
visitor does can read or change a real farmer's data. It has no email sender, no phone and no AI helper.
Everything in it expires after a day through DynamoDB's TTL.
"""

import re
import secrets
import time

LIFETIME = 24 * 3600
MAX_OPEN = 1000  # copies at once, against bulk creation
TOKEN = re.compile(r"Bearer guest\.([0-9a-f]{24})\.([\w-]{20,100})")


class GuestStore:
    """The same small API as the real store, with every key moved into one visitor's own space."""

    def __init__(self, base, guest_id, expires):
        self.base, self.prefix, self.expires = base, f"GUEST#{guest_id}#", expires

    def _own(self, row):
        if row is None:
            return None
        row = {**row, "pk": row["pk"][len(self.prefix):]}
        if row.get("expires_at") == self.expires:  # ours, not the record's
            del row["expires_at"]
        return row

    def get(self, pk, sk):
        return self._own(self.base.get(self.prefix + pk, sk))

    def query(self, pk, prefix=""):
        return [self._own(r) for r in self.base.query(self.prefix + pk, prefix)]

    def put(self, item, expect=None):
        self.base.put({**item, "pk": self.prefix + item["pk"],
                       "expires_at": min(item.get("expires_at", self.expires), self.expires)}, expect=expect)

    def delete(self, pk, sk):
        self.base.delete(self.prefix + pk, sk)


class GuestPhotos:
    """Photos under guest-<id>-<farm>, which the bucket deletes after two days (infra/live.yaml)."""

    def __init__(self, base, guest_id):
        self.base, self.prefix = base, f"guest-{guest_id}-"

    def put(self, farm_id, photo_id, data):
        self.base.put(self.prefix + farm_id, photo_id, data)

    def get(self, farm_id, photo_id):
        return self.base.get(self.prefix + farm_id, photo_id)

    def delete(self, farm_id, photo_id):
        self.base.delete(self.prefix + farm_id, photo_id)


class NoMail:
    """There is nobody to email: a visitor could type any address into Invite."""
    kind = "off"

    def send_code(self, email, code):
        raise RuntimeError("Email is off in the demo")

    def send_notice(self, email, subject, body, html=None):
        raise RuntimeError("Email is off in the demo")


def _copy(live, guest_id, expires):
    from .api import LiveAPI
    api = LiveAPI(GuestStore(live.store, guest_id, expires), live.auth.secret, NoMail(), now=live.now,
                  fetcher=live.fetcher, photos=live.photos and GuestPhotos(live.photos, guest_id))
    api.guests = False  # no copies inside a copy
    return api


def find(live, authorization):
    """(copy's API, guest id, inner Authorization) for a demo token; None for any other token."""
    match = TOKEN.fullmatch(authorization) if isinstance(authorization, str) else None
    if not match:
        return None
    row = live.store.get("GUESTS", match[1])
    return (_copy(live, match[1], row["expires_at"]) if row else None, match[1], "Bearer " + match[2])


def _token(api, guest_id, role):
    user = next(u for u in api.rows("USERS") if u.get("guest") == role)
    return {"token": f"guest.{guest_id}.{api.auth.start(user['user_id'])}", "user": api.public(user)}


def enter(live, role, language, authorization):
    """Start a new copy, or change sides (farmer or admin) inside the visitor's own one."""
    from .api import LiveProblem
    found = find(live, authorization)
    if found and found[0]:
        api, guest_id, inner = found
        if api.auth.session(inner):
            api.auth.sign_out(inner)
            return _token(api, guest_id, role)
    if len(live.store.query("GUESTS")) >= MAX_OPEN:
        raise LiveProblem(503, "TOO_MANY_REQUESTS", "Too many demos are open right now. Try again later.")
    guest_id, expires = secrets.token_hex(12), int(time.time()) + LIFETIME
    api = _copy(live, guest_id, expires)
    seed(api, language)
    live.store.put({"pk": "GUESTS", "sk": guest_id, "expires_at": expires})  # last: a half-built copy stays shut
    return _token(api, guest_id, role)


def seed(api, language):
    """A small made-up district: one farm with a practice frost alert, one waiting for a real forecast."""
    from .api import CONSENT_VERSION

    def call(method, path, body):
        status, data = api.handle(method, "/v2" + path, "Bearer " + admin_token, body)
        if status >= 300:
            raise RuntimeError(f"Demo setup failed at {path}: {data}")
        return data

    def mark(user_id, **extra):
        user = api.one("USERS", user_id)
        api.save("USERS", user_id, {**user, "language": language,
                                    "consent": {"version": CONSENT_VERSION, "at": api.stamp()}, **extra}, user["revision"])

    admin = api.bootstrap_admin("admin@example.org", "Demo Admin")
    mark(admin["user_id"], guest="admin")
    admin_token = api.auth.start(admin["user_id"])
    call("PUT", "/settings", {"revision": 0, "email_alerts": False})
    people = [("Ramesh Kumar", "ramesh@example.org", "Khandauli", 27.32, 78.08, "practice", "farmer", "Ramesh's farm", [
                  ("Potato (low corner)", "potato", "green_foliage", "low", 1, 50000),
                  ("Mustard (middle)", "mustard", "pod_filling", "middle", 1.5, 45000),
                  ("Wheat (high side)", "wheat", "flowering", "high", 1, 30000)]),
              ("Sunita Devi", "sunita@example.org", "Etmadpur", 27.236, 78.199, "real", None, "Sunita's farm", [
                  ("Potato plot", "potato", "green_foliage", "middle", 2, 90000)])]
    villages = {}
    for name, email, village, lat, lon, weather, guest, farm, fields in people:
        v = call("POST", "/villages", {"name": village, "district": "Agra", "state": "Uttar Pradesh"})["village"]
        villages[village] = v["village_id"]
        z = call("POST", "/zones", {"village_id": v["village_id"], "name": f"{village} fields", "lat": lat, "lon": lon,
                                    "weather": weather})["zone"]
        user = api._create_user(None, {"email": email, "name": name, "role": "farmer", "village_ids": [v["village_id"]]})
        mark(user["user_id"], **({"guest": guest} if guest else {}))
        call("POST", "/farms", {"name": farm, "village_id": v["village_id"], "zone_id": z["zone_id"],
                                "owner_id": user["user_id"], "fields": [
                                    dict(zip(("name", "crop", "stage", "position", "area_acres", "value_inr"), f)) for f in fields]})
        if weather == "practice":
            call("POST", f"/zones/{z['zone_id']}/refresh", {})
    # Someone waiting for approval, so the admin has a registration to decide.
    api._create_user(None, {"email": "mohan@example.org", "name": "Mohan Singh", "role": "farmer", "language": language,
                            "village_ids": [villages["Khandauli"]]}, status="pending",
                     extra={"source": "self", "requested_at": api.stamp(),
                            "consent": {"version": CONSENT_VERSION, "at": api.stamp()}})
    api.auth.sign_out("Bearer " + admin_token)

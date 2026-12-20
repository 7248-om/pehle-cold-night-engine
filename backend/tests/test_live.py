"""Live mode: accounts, roles, farms, forecasts and tonight's check. Offline: no network, no AWS."""

import io
import re
import sys
import tempfile
import time
import unittest
from datetime import datetime, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
sys.path.insert(0, str(ROOT))

from live.api import CONSENT_VERSION, LiveAPI  # noqa: E402
from live.auth import ConsoleMailer  # noqa: E402
from live.store import Conflict, FileStore  # noqa: E402
from live.testing import fake_fetcher  # noqa: E402
from pehle_engine.forecast import IST  # noqa: E402

EVENING = datetime(2026, 12, 18, 18, 30, tzinfo=IST)
FIELD = {"name": "Potato plot", "crop": "potato", "stage": "green_foliage", "position": "low",
         "area_acres": 1, "value_inr": 60000}


class Live(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.store = FileStore(Path(self.dir.name) / "store.json")
        self.mail = ConsoleMailer(stream=io.StringIO())
        self.clock = [EVENING]
        self.kind = ["cold"]
        def fetch(url):
            return fake_fetcher(self.kind[0])(url)
        fetch.synthetic = True
        self.api = LiveAPI(self.store, b"k" * 32, self.mail, now=lambda: self.clock[0], fetcher=fetch)
        self.admin = self.api.bootstrap_admin("Admin@Example.org", "Asha Admin")
        self.tokens = {}
        self.a = self.sign_in("admin@example.org")
        self.ok(self.call("PUT", "/v2/me/consent", self.a, {"version": CONSENT_VERSION}))

    def tearDown(self):
        self.dir.cleanup()

    def call(self, method, path, token=None, body=None):
        return self.api.handle(method, path, token and "Bearer " + token, body)

    def ok(self, result, status=None):
        code, body = result
        self.assertLess(code, 300, body)
        if status:
            self.assertEqual(code, status)
        return body

    def sign_in(self, email):
        self.ok(self.call("POST", "/v2/auth/code", body={"email": email}), 202)
        code = [c for e, c in self.mail.sent if e == email and c.isdigit()][-1]
        return self.ok(self.call("POST", "/v2/auth/verify", body={"email": email, "code": code}))["token"]

    def setup_village(self):
        v = self.ok(self.call("POST", "/v2/villages", self.a,
                              {"name": "Khandauli", "district": "Agra", "state": "Uttar Pradesh"}))["village"]
        z = self.ok(self.call("POST", "/v2/zones", self.a, {"village_id": v["village_id"], "name": "North fields",
                                                             "lat": 27.32, "lon": 78.08}))["zone"]
        return v, z

    def farmer(self, village, email="ravi@example.org", consent=True):
        user = self.ok(self.call("POST", "/v2/users", self.a, {"email": email, "name": "Ravi",
                                                               "role": "farmer", "village_ids": [village]}))["user"]
        token = self.sign_in(email)
        if consent:
            self.ok(self.call("PUT", "/v2/me/consent", token, {"version": CONSENT_VERSION}))
        return user, token

    def farm(self, village, zone, owner, token=None):
        return self.ok(self.call("POST", "/v2/farms", token or self.a, {
            "name": "Ravi's farm", "village_id": village, "zone_id": zone, "owner_id": owner,
            "fields": [FIELD, {**FIELD, "name": "Wheat", "crop": "wheat", "stage": "flowering",
                               "position": "high", "value_inr": 30000}]}), 201)["farm"]


class TestAdminFarmer(Live):
    def test_switch_is_session_scoped_and_farms_are_private(self):
        v, z = self.setup_village()
        vid = v["village_id"]
        other, farmer = self.farmer(vid)
        theirs = self.farm(vid, z["zone_id"], other["user_id"])
        admin2 = self.sign_in("admin@example.org")
        def switch(token, role, **extra):
            return self.call("PUT", "/v2/me/role", token, {"role": role, **extra})
        self.assertEqual(switch(farmer, "admin")[0], 403)
        self.assertEqual(switch(self.a, "farmer")[0], 400)
        self.assertEqual(switch(self.a, "farmer", village_id="missing")[0], 404)
        view = self.ok(switch(self.a, "farmer", village_id=vid))["user"]
        self.assertEqual(view["role"], "farmer")
        self.assertEqual(self.call("GET", "/v2/users", self.a)[0], 403)
        self.assertEqual(self.call("GET", "/v2/users", admin2)[0], 200)
        self.assertEqual(self.call("GET", "/v2/farms/" + theirs["farm_id"], self.a)[0], 404)
        self.assertEqual(self.call("POST", "/v2/me/delete", self.a, {"confirm_email": view["email"]})[0], 403)
        self.ok(self.call("PUT", "/v2/me", self.a, {"revision": view["revision"], "name": "Asha"}))
        mine = self.ok(self.call("POST", "/v2/farms", self.a, {
            "name": "Home", "village_id": vid, "zone_id": z["zone_id"], "fields": [FIELD]}))["farm"]
        self.assertEqual(mine["owner_id"], self.admin["user_id"])
        self.assertEqual(self.ok(switch(self.a, "admin"))["user"]["role"], "admin")
        self.assertEqual(len(self.ok(self.call("GET", "/v2/farms", self.a))["farms"]), 2)
        self.ok(switch(self.a, "farmer"))
        self.assertEqual(self.ok(self.call("GET", "/v2/farms", self.a))["farms"], [mine])
        self.ok(self.call("POST", "/v2/auth/sign-out", self.a, {}))
        self.assertEqual(switch(self.a, "admin")[0], 401)


class TestStore(Live):
    def test_revision_guard_and_persistence(self):
        self.store.put({"pk": "X", "sk": "1", "revision": 1}, expect=0)
        with self.assertRaises(Conflict):
            self.store.put({"pk": "X", "sk": "1", "revision": 1}, expect=0)
        with self.assertRaises(Conflict):
            self.store.put({"pk": "X", "sk": "1", "revision": 2}, expect=5)
        self.store.put({"pk": "X", "sk": "1", "revision": 2}, expect=1)
        again = FileStore(self.store.path)
        self.assertEqual(again.get("X", "1")["revision"], 2)

    def test_dynamo_store_matches(self):
        try:
            import boto3
            from moto import mock_aws
        except ImportError:
            self.skipTest("boto3 and moto are in backend/.venv")
        from live.store import DynamoStore
        with mock_aws():
            table = boto3.resource("dynamodb", region_name="ap-south-1").create_table(
                TableName="t", BillingMode="PAY_PER_REQUEST",
                AttributeDefinitions=[{"AttributeName": k, "AttributeType": "S"} for k in ("pk", "sk")],
                KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}])
            store = DynamoStore(table)
            store.put({"pk": "LIVE#A", "sk": "1", "revision": 1, "lat": 27.32, "n": 3}, expect=0)
            with self.assertRaises(Conflict):
                store.put({"pk": "LIVE#A", "sk": "1", "revision": 2}, expect=7)
            self.assertEqual(store.query("LIVE#A"), [{"pk": "LIVE#A", "sk": "1", "revision": 1, "lat": 27.32, "n": 3}])


class TestAuth(Live):
    def test_codes_are_only_sent_to_invited_people(self):
        before = len(self.mail.sent)
        code, body = self.call("POST", "/v2/auth/code", body={"email": "stranger@example.org"})
        self.assertEqual(code, 202)
        self.assertEqual(len(self.mail.sent), before)

    def test_wrong_code_limits_and_sign_out(self):
        self.ok(self.call("POST", "/v2/auth/code", body={"email": "admin@example.org"}))
        right = self.mail.sent[-1][1]
        wrong = "000000" if right != "000000" else "111111"
        for _ in range(5):
            self.assertEqual(self.call("POST", "/v2/auth/verify", body={"email": "admin@example.org", "code": wrong})[0], 401)
        self.assertEqual(self.call("POST", "/v2/auth/verify", body={"email": "admin@example.org", "code": right})[0], 401)
        self.assertEqual(self.call("POST", "/v2/auth/code", body={"email": "admin@example.org"})[0], 202)
        self.assertEqual(self.call("POST", "/v2/auth/code", body={"email": "admin@example.org"})[0], 429)
        self.assertEqual(self.call("GET", "/v2/me", self.a)[0], 200)
        self.ok(self.call("POST", "/v2/auth/sign-out", self.a, {}))
        self.assertEqual(self.call("GET", "/v2/me", self.a)[0], 401)
        self.assertEqual(self.call("GET", "/v2/me", "made-up")[0], 401)

    def test_code_expires_and_disabled_users_lose_access(self):
        v, _ = self.setup_village()
        user, token = self.farmer(v["village_id"])
        self.ok(self.call("PUT", f"/v2/users/{user['user_id']}", self.a, {"revision": user["revision"] + 1,
                                                                          "status": "disabled"}))
        self.assertEqual(self.call("GET", "/v2/me", token)[0], 401)

    def test_bootstrap_only_once_and_last_admin_kept(self):
        self.assertEqual(self.api.handle("GET", "/v2/me", None, None)[0], 401)
        with self.assertRaises(Exception):
            self.api.bootstrap_admin("second@example.org", "Second")
        me = self.ok(self.call("GET", "/v2/me", self.a))["user"]
        code, body = self.call("PUT", f"/v2/users/{me['user_id']}", self.a, {"revision": me["revision"], "role": "farmer"})
        self.assertEqual(code, 400)


class TestRoles(Live):
    def test_consent_is_required_before_farm_data(self):
        v, z = self.setup_village()
        user, token = self.farmer(v["village_id"], consent=False)
        self.assertEqual(self.call("GET", "/v2/farms", token)[1]["error"]["code"], "CONSENT_REQUIRED")
        self.ok(self.call("PUT", "/v2/me/consent", token, {"version": CONSENT_VERSION}))
        self.assertEqual(self.ok(self.call("GET", "/v2/farms", token))["farms"], [])

    def test_farmers_see_only_their_own_farm(self):
        v, z = self.setup_village()
        ravi, rt = self.farmer(v["village_id"])
        sita, st = self.farmer(v["village_id"], "sita@example.org")
        farm = self.farm(v["village_id"], z["zone_id"], ravi["user_id"])
        self.assertEqual(len(self.ok(self.call("GET", "/v2/farms", rt))["farms"]), 1)
        self.assertEqual(self.ok(self.call("GET", "/v2/farms", st))["farms"], [])
        self.assertEqual(self.call("GET", f"/v2/farms/{farm['farm_id']}", st)[0], 404)
        self.assertEqual(self.call("GET", "/v2/users", rt)[0], 403)
        self.assertEqual(self.call("GET", "/v2/audit", rt)[0], 403)
        self.assertEqual(self.call("POST", "/v2/villages", rt, {"name": "x", "district": "y", "state": "z"})[0], 403)
        # Farmers edit their fields but not the owner or place.
        changed = self.ok(self.call("PUT", f"/v2/farms/{farm['farm_id']}", rt,
                                    {"revision": farm["revision"], "fields": [FIELD]}))["farm"]
        self.assertEqual(len(changed["fields"]), 1)
        self.assertEqual(self.call("PUT", f"/v2/farms/{farm['farm_id']}", rt,
                                   {"revision": changed["revision"], "owner_id": sita["user_id"]})[0], 403)
        self.assertEqual(self.call("PUT", f"/v2/farms/{farm['farm_id']}", rt,
                                   {"revision": farm["revision"], "fields": [FIELD]})[0], 409)

    def test_coordinators_are_limited_to_their_villages(self):
        v1, z1 = self.setup_village()
        v2, z2 = self.setup_village()
        self.ok(self.call("POST", "/v2/users", self.a, {"email": "co@example.org", "name": "Meena",
                                                        "role": "coordinator", "village_ids": [v1["village_id"]]}))
        co = self.sign_in("co@example.org")
        self.ok(self.call("PUT", "/v2/me/consent", co, {"version": CONSENT_VERSION}))
        self.assertEqual(self.call("POST", "/v2/users", co, {"email": "x@example.org", "name": "X", "role": "coordinator",
                                                             "village_ids": [v1["village_id"]]})[0], 403)
        self.assertEqual(self.call("POST", "/v2/users", co, {"email": "x@example.org", "name": "X", "role": "farmer",
                                                             "village_ids": [v2["village_id"]]})[0], 403)
        farmer = self.ok(self.call("POST", "/v2/users", co, {"email": "x@example.org", "name": "X", "role": "farmer",
                                                             "village_ids": [v1["village_id"]]}), 201)["user"]
        self.farm(v1["village_id"], z1["zone_id"], farmer["user_id"], token=co)
        self.assertEqual(self.call("POST", f"/v2/zones/{z2['zone_id']}/refresh", co, {})[0], 403)
        names = [v["village_id"] for v in self.ok(self.call("GET", "/v2/villages", co))["villages"]]
        self.assertEqual(names, [v1["village_id"]])

    def test_validation(self):
        v, z = self.setup_village()
        ravi, _ = self.farmer(v["village_id"])
        bad = [{**FIELD, "crop": "banana"}, {**FIELD, "position": "valley"}, {**FIELD, "area_acres": 0},
               {**FIELD, "value_inr": -1}, {**FIELD, "colour": "red"}]
        for field in bad:
            code, _ = self.call("POST", "/v2/farms", self.a, {"name": "F", "village_id": v["village_id"],
                                                               "zone_id": z["zone_id"], "owner_id": ravi["user_id"],
                                                               "fields": [field]})
            self.assertEqual(code, 400, field)
        self.assertEqual(self.call("POST", "/v2/zones", self.a, {"village_id": v["village_id"], "name": "Paris",
                                                                 "lat": 48.85, "lon": 2.35})[0], 400)
        self.assertEqual(self.call("POST", "/v2/users", self.a, {"email": "not-an-email", "name": "N",
                                                                 "role": "farmer", "village_ids": [v["village_id"]]})[0], 400)
        self.assertEqual(self.call("POST", "/v2/users", self.a, {"email": "ravi@example.org", "name": "N",
                                                                 "role": "farmer", "village_ids": [v["village_id"]]})[0], 409)


class TestTonight(Live):
    def test_cold_forecast_creates_one_alert_and_farmer_opens_it(self):
        v, z = self.setup_village()
        ravi, rt = self.farmer(v["village_id"])
        farm = self.farm(v["village_id"], z["zone_id"], ravi["user_id"])
        night = self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", rt))
        self.assertEqual(night["status"], "no_forecast")
        result = self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))
        self.assertTrue(result["fetched"])
        self.assertEqual(result["farms_checked"], 1)
        night = self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", rt))
        self.assertTrue(night["at_risk"])
        self.assertTrue(night["simulated"])  # synthetic test forecast, never shown as real
        potato = next(f for f in night["fields"] if f["crop"] == "potato")
        self.assertTrue(potato["frost_windows"])
        self.assertTrue(night["tasks"])
        first = night["alert"]["created_at"]
        self.clock[0] = EVENING.replace(hour=19)
        self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))
        again = self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", rt))
        self.assertEqual(again["alert"]["created_at"], first)
        self.assertEqual(self.call("PUT", f"/v2/farms/{farm['farm_id']}/alert/opened", self.a, {})[0], 403)
        opened = self.ok(self.call("PUT", f"/v2/farms/{farm['farm_id']}/alert/opened", rt, {}))["alert"]
        self.assertTrue(opened["opened_at"])
        board = self.ok(self.call("GET", "/v2/board", self.a))
        self.assertEqual(board["counts"], {"farms": 1, "at_risk": 1, "alerts": 1, "opened": 1, "not_checked": 0,
                                           "requests": 0, "needs_call": 0})
        actions = [e["action"] for e in self.ok(self.call("GET", "/v2/audit", self.a))["events"]]
        self.assertEqual(actions.count("alert.created"), 1)
        self.assertIn("alert.opened", actions)

    def test_each_field_has_the_planner_hours_for_the_night_scene(self):
        v, z = self.setup_village()
        ravi, rt = self.farmer(v["village_id"])
        farm = self.farm(v["village_id"], z["zone_id"], ravi["user_id"])
        self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))
        night = self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", rt))
        self.assertEqual([f["position"] for f in night["fields"]], ["low", "high"])
        for field in night["fields"]:
            hours = [h["hour"][11:16] for h in field["hourly"]]
            self.assertEqual((len(hours), hours[0], hours[-1]), (9, "21:00", "05:00"))
            self.assertEqual(round(min(h["field_c"] for h in field["hourly"]), 1), field["lowest_field_c"])
            self.assertIsInstance(field["threshold_is_placeholder"], bool)

    def test_mild_night_clears_and_outage_keeps_last_forecast(self):
        v, z = self.setup_village()
        ravi, rt = self.farmer(v["village_id"])
        farm = self.farm(v["village_id"], z["zone_id"], ravi["user_id"])
        self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))
        self.kind[0] = "down"
        self.clock[0] = EVENING.replace(hour=20)
        down = self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))
        self.assertEqual(down["reason"], "provider_error")
        zone = self.ok(self.call("GET", "/v2/zones", self.a))["zones"][0]
        self.assertEqual(zone["forecast"]["captures"], 1)
        self.assertEqual(zone["forecast"]["last_error"], "OSError")
        self.assertTrue(self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", rt))["at_risk"])
        self.kind[0] = "mild"
        self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))
        night = self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", rt))
        self.assertFalse(night["at_risk"])
        self.assertEqual(night["alert"]["status"], "cleared")

    def test_scheduled_refresh_skips_recent_captures(self):
        v, z = self.setup_village()
        ravi, _ = self.farmer(v["village_id"])
        self.farm(v["village_id"], z["zone_id"], ravi["user_id"])
        self.assertTrue(self.api.refresh_all()[0]["fetched"])
        self.assertEqual(self.api.refresh_all()[0]["reason"], "recent")


class TestRegistration(Live):
    def register(self, village, email="new@example.org", **extra):
        body = {"email": email, "name": "Naya Kisan", "village_id": village, "language": "hi",
                "consent_version": CONSENT_VERSION, **extra}
        return self.call("POST", "/v2/auth/register", body=body)

    def verify(self, email="new@example.org"):
        return self.call("POST", "/v2/auth/verify", body={"email": email, "code": self.mail.sent[-1][1]})

    def test_public_village_list_shows_names_only(self):
        v, _ = self.setup_village()
        public = self.ok(self.call("GET", "/v2/public/villages"))
        self.assertEqual(public["consent_version"], CONSENT_VERSION)
        rows = public["villages"]
        self.assertEqual(rows, [{"village_id": v["village_id"], "name": "Khandauli", "district": "Agra",
                                 "state": "Uttar Pradesh"}])
        self.assertEqual(self.call("GET", "/v2/villages")[0], 401)

    def test_register_verify_wait_then_approve(self):
        v, z = self.setup_village()
        self.ok(self.register(v["village_id"]), 202)
        self.assertEqual(self.mail.sent[-1][0], "new@example.org")
        users = self.ok(self.call("GET", "/v2/users", self.a))["users"]
        self.assertNotIn("new@example.org", [u["email"] for u in users])  # not a user until the email is proven
        token = self.ok(self.verify())["token"]
        me = self.ok(self.call("GET", "/v2/me", token))["user"]
        self.assertEqual((me["status"], me["role"], me["source"]), ("pending", "farmer", "self"))
        self.assertEqual(me["consent"]["version"], CONSENT_VERSION)
        for method, path in (("GET", "/v2/farms"), ("GET", "/v2/zones"), ("GET", "/v2/crops")):
            self.assertEqual(self.call(method, path, token)[1]["error"]["code"], "PENDING_APPROVAL")
        self.assertEqual(self.ok(self.call("GET", "/v2/board", self.a))["counts"]["requests"], 1)
        approved = self.ok(self.call("PUT", f"/v2/users/{me['user_id']}", self.a,
                                     {"revision": me["revision"], "status": "active"}))["user"]
        self.assertTrue(approved["approved_at"])
        self.assertEqual(self.ok(self.call("GET", "/v2/farms", token))["farms"], [])
        # The approved farmer adds their own farm, in their own village only.
        zones = self.ok(self.call("GET", "/v2/zones", token))["zones"]
        self.assertEqual([x["zone_id"] for x in zones], [z["zone_id"] for z in [z]])
        farm = self.ok(self.call("POST", "/v2/farms", token, {"name": "Mera khet", "village_id": v["village_id"],
                                                               "zone_id": z["zone_id"], "fields": [FIELD]}), 201)["farm"]
        self.assertEqual(farm["owner_id"], me["user_id"])
        self.assertEqual(self.call("POST", "/v2/farms", token, {"name": "x", "village_id": v["village_id"],
                                                                "zone_id": z["zone_id"], "owner_id": "u-other",
                                                                "fields": [FIELD]})[0], 400)
        actions = [e["action"] for e in self.ok(self.call("GET", "/v2/audit", self.a))["events"]]
        self.assertIn("user.register", actions)
        self.assertIn("user.approve", actions)

    def test_rejected_registrations_cannot_sign_in(self):
        v, _ = self.setup_village()
        self.register(v["village_id"])
        token = self.ok(self.verify())["token"]
        me = self.ok(self.call("GET", "/v2/me", token))["user"]
        self.ok(self.call("PUT", f"/v2/users/{me['user_id']}", self.a, {"revision": me["revision"], "status": "rejected"}))
        self.assertEqual(self.call("GET", "/v2/me", token)[0], 401)
        sent = len(self.mail.sent)
        self.ok(self.call("POST", "/v2/auth/code", body={"email": "new@example.org"}), 202)
        self.assertEqual(len(self.mail.sent), sent)
        self.ok(self.register(v["village_id"]), 202)  # same answer, but no new code or account
        self.assertEqual(len(self.mail.sent), sent)

    def test_existing_emails_are_not_revealed_or_changed(self):
        v, _ = self.setup_village()
        ravi, _ = self.farmer(v["village_id"])
        code, body = self.register(v["village_id"], email="ravi@example.org", name="Someone Else")
        self.assertEqual(code, 202)
        token = self.ok(self.verify("ravi@example.org"))["token"]
        self.assertEqual(self.ok(self.call("GET", "/v2/me", token))["user"]["name"], "Ravi")

    def test_registration_validation_and_expiry(self):
        v, _ = self.setup_village()
        self.assertEqual(self.register("v-missing")[0], 404)
        self.assertEqual(self.register(v["village_id"], consent_version="old")[0], 400)
        self.assertEqual(self.register(v["village_id"], role="admin")[0], 400)
        self.ok(self.register(v["village_id"]))
        self.store.data[("LIVE#SIGNUP", "new@example.org")]["expires_at"] = 0
        self.assertEqual(self.verify()[0], 401)

    def test_coordinators_approve_only_their_villages(self):
        v1, _ = self.setup_village()
        v2, _ = self.setup_village()
        self.ok(self.call("POST", "/v2/users", self.a, {"email": "co@example.org", "name": "Meena",
                                                        "role": "coordinator", "village_ids": [v1["village_id"]]}))
        co = self.sign_in("co@example.org")
        self.ok(self.call("PUT", "/v2/me/consent", co, {"version": CONSENT_VERSION}))
        self.register(v2["village_id"], email="far@example.org")
        far = self.ok(self.verify("far@example.org"))["token"]
        me = self.ok(self.call("GET", "/v2/me", far))["user"]
        self.assertNotIn(me["user_id"], [u["user_id"] for u in self.ok(self.call("GET", "/v2/users", co))["users"]])
        self.assertEqual(self.call("PUT", f"/v2/users/{me['user_id']}", co,
                                   {"revision": me["revision"], "status": "active"})[0], 403)
        self.assertEqual(self.ok(self.call("GET", "/v2/board", co))["counts"]["requests"], 0)


class TestFollowUp(Live):
    def setUp(self):
        Live.setUp(self)  # shared with TestMessages
        v, z = self.setup_village()
        self.v, self.z = v, z
        self.ravi, self.rt = self.farmer(v["village_id"])
        coord = self.ok(self.call("POST", "/v2/users", self.a, {"email": "meena@example.org", "name": "Meena",
                                                               "role": "coordinator", "language": "en",
                                                               "village_ids": [v["village_id"]]}))["user"]
        self.ct = self.sign_in(coord["email"])
        self.ok(self.call("PUT", "/v2/me/consent", self.ct, {"version": CONSENT_VERSION}))
        self.farm_row = self.farm(v["village_id"], z["zone_id"], self.ravi["user_id"])

    def notices(self, email):
        """Alert emails only: not sign-in codes, and not the invitation that setUp causes."""
        return [s for e, s in self.mail.sent if e == email and not s.isdigit() and "added to Pehle" not in s]

    def at(self, hour, minute=0):
        self.clock[0] = EVENING.replace(hour=hour, minute=minute)

    def refresh(self):
        self.ok(self.call("POST", f"/v2/zones/{self.z['zone_id']}/refresh", self.a, {}))

    def test_alert_email_then_reminder_then_coordinator_once_each(self):
        self.refresh()
        self.assertEqual(self.notices("ravi@example.org"), ["[अभ्यास] पहले: आज रात Ravi's farm पर पाले का खतरा · Frost risk tonight"])
        self.assertEqual(self.api.follow_up(), [])  # too early
        self.at(19, 0)
        self.assertEqual(self.api.follow_up(), [self.farm_row["farm_id"]])
        self.assertEqual(len(self.notices("ravi@example.org")), 2)
        self.assertEqual(self.notices("meena@example.org"), [])
        self.at(19, 30)
        self.api.follow_up()
        self.assertEqual(self.notices("meena@example.org"), ["[Practice] Pehle: Ravi has not read tonight's frost alert · किसान को फ़ोन करें"])
        self.at(21, 0)
        self.refresh()
        self.assertEqual(self.api.follow_up(), [])  # nothing repeats
        self.assertEqual(len(self.notices("ravi@example.org")), 2)
        board = self.ok(self.call("GET", "/v2/board", self.ct))
        self.assertEqual(board["counts"]["needs_call"], 1)
        alert = board["farms"][0]["alert"]
        self.assertEqual((alert["channel"], alert["coordinators_told"]), ("in_app+email", 1))
        self.ok(self.call("PUT", f"/v2/farms/{self.farm_row['farm_id']}/alert/opened", self.rt, {}))
        self.assertEqual(self.ok(self.call("GET", "/v2/board", self.ct))["counts"]["needs_call"], 0)
        actions = [e["action"] for e in self.ok(self.call("GET", "/v2/audit", self.a))["events"]]
        self.assertEqual((actions.count("alert.reminded"), actions.count("alert.escalated")), (1, 1))

    def test_opened_alerts_get_no_reminder(self):
        self.refresh()
        self.ok(self.call("PUT", f"/v2/farms/{self.farm_row['farm_id']}/alert/opened", self.rt, {}))
        self.at(21)
        self.assertEqual(self.api.follow_up(), [])
        self.assertEqual(len(self.notices("ravi@example.org")), 1)

    def test_pause_stops_every_email_but_the_app_still_shows_risk(self):
        settings = self.ok(self.call("GET", "/v2/settings", self.a))["settings"]
        self.assertEqual((settings["paused"], settings["reminder_minutes"]), (False, 30))
        self.assertEqual(self.call("PUT", "/v2/settings", self.ct, {"revision": 0, "paused": True})[0], 403)
        self.ok(self.call("PUT", "/v2/settings", self.a, {"revision": 0, "paused": True,
                                                          "paused_reason": "Checking a forecast problem"}))
        self.assertEqual(self.call("PUT", "/v2/settings", self.a, {"revision": 0, "paused": False})[0], 409)
        self.refresh()
        self.at(21)
        self.api.follow_up()
        self.assertEqual(self.notices("ravi@example.org"), [])
        self.assertEqual(self.notices("meena@example.org"), [])
        self.assertTrue(self.ok(self.call("GET", f"/v2/farms/{self.farm_row['farm_id']}/tonight", self.rt))["at_risk"])
        board = self.ok(self.call("GET", "/v2/board", self.a))
        self.assertTrue(board["sending"]["paused"])
        self.assertEqual(board["counts"]["needs_call"], 1)  # the board still flags who has not read it

    def test_one_phone_message_when_risk_starts_or_returns_and_none_while_paused(self):
        sent = []
        self.api.phone = lambda key, text: sent.append((key, text))
        self.refresh()
        self.at(19)
        self.refresh()
        self.assertEqual(len(sent), 1)
        self.assertIn("पाले का खतरा", sent[0][1])
        self.assertIn("असली चेतावनी नहीं है", sent[0][1])  # a test forecast is never sent as a real warning
        night = self.api.store.query("LIVE#NIGHT#" + self.api.now().date().isoformat())[0]
        night["alert"]["status"] = "cleared"
        self.api.store.put(night)
        self.at(20)
        self.api.check(self.farm_row)
        self.assertEqual(len({key for key, _ in sent}), 2)
        self.api.settings = lambda: {"paused": True}
        night = self.api.store.query(night["pk"])[0]
        night["alert"]["status"] = "cleared"
        self.api.store.put(night)
        self.api.check(self.farm_row)
        self.assertEqual(len(sent), 2)

    def test_settings_are_checked(self):
        for body in ({"revision": 0, "reminder_minutes": 5}, {"revision": 0, "paused": "yes"},
                     {"revision": 0, "reminder_minutes": 90, "coordinator_minutes": 60},
                     {"revision": 0, "volume": 3}, {"paused": True}):
            self.assertEqual(self.call("PUT", "/v2/settings", self.a, body)[0], 400, body)
        self.assertEqual(self.call("GET", "/v2/settings", self.rt)[0], 403)
        saved = self.ok(self.call("PUT", "/v2/settings", self.a, {"revision": 0, "reminder_minutes": 20,
                                                                  "coordinator_minutes": 45}))["settings"]
        self.assertEqual((saved["reminder_minutes"], saved["coordinator_minutes"], saved["revision"]), (20, 45, 1))

    def test_a_failed_email_does_not_stop_the_check(self):
        def broken(*args):
            raise ConnectionError("mail down")
        self.mail.send_notice = broken
        self.refresh()
        night = self.ok(self.call("GET", f"/v2/farms/{self.farm_row['farm_id']}/tonight", self.rt))
        self.assertTrue(night["alert"] and night["alert"]["status"] == "active")
        self.assertNotIn("emailed_at", night["alert"])
        actions = [e["action"] for e in self.ok(self.call("GET", "/v2/audit", self.a))["events"]]
        self.assertIn("email.failed", actions)


class TestMessages(Live):
    """The farmer's in-app inbox: alert, reminder and all-clear, in their language."""
    setUp, notices, at, refresh = TestFollowUp.setUp, TestFollowUp.notices, TestFollowUp.at, TestFollowUp.refresh

    def inbox(self, token=None):
        return self.ok(self.call("GET", "/v2/messages", token or self.rt))

    def test_alert_reminder_and_all_clear_arrive_in_the_inbox(self):
        self.refresh()
        box = self.inbox()
        self.assertEqual((box["unread"], [m["kind"] for m in box["messages"]]), (1, ["alert"]))
        alert = box["messages"][0]
        self.assertIn("पाले का खतरा", alert["body"])  # Ravi reads Hindi
        self.assertTrue(alert["emailed"])
        self.at(19)
        self.api.follow_up()
        self.assertEqual([m["kind"] for m in self.inbox()["messages"]], ["reminder", "alert"])
        self.kind[0] = "mild"
        self.at(21)
        self.refresh()
        box = self.inbox()
        self.assertEqual(box["messages"][0]["kind"], "cleared")
        self.assertFalse(box["messages"][0]["emailed"])  # good news: in the app only
        self.assertEqual(len(self.notices("ravi@example.org")), 2)  # alert + reminder emails only

    def test_reading_the_alert_message_opens_the_alert(self):
        self.refresh()
        message = self.inbox()["messages"][0]
        self.ok(self.call("PUT", f"/v2/messages/{message['message_id']}/read", self.rt, {}))
        self.assertEqual(self.inbox()["unread"], 0)
        night = self.ok(self.call("GET", f"/v2/farms/{self.farm_row['farm_id']}/tonight", self.rt))
        self.assertTrue(night["alert"]["opened_at"])
        self.at(21)
        self.assertEqual(self.api.follow_up(), [])  # read, so no reminder

    def test_i_have_read_this_marks_messages_read(self):
        self.refresh()
        self.ok(self.call("PUT", f"/v2/farms/{self.farm_row['farm_id']}/alert/opened", self.rt, {}))
        self.assertEqual(self.inbox()["unread"], 0)

    def test_paused_emails_still_reach_the_inbox_and_inboxes_are_private(self):
        self.ok(self.call("PUT", "/v2/settings", self.a, {"revision": 0, "paused": True}))
        self.refresh()
        self.assertEqual(self.notices("ravi@example.org"), [])
        box = self.inbox()
        self.assertEqual(len(box["messages"]), 1)
        self.assertFalse(box["messages"][0]["emailed"])
        self.assertEqual(self.inbox(self.ct)["messages"], [])  # the coordinator's own inbox
        mid = box["messages"][0]["message_id"]
        self.assertEqual(self.call("PUT", f"/v2/messages/{mid}/read", self.ct, {})[0], 404)
        self.at(19, 30)
        self.api.follow_up()
        self.assertEqual([m["kind"] for m in self.inbox(self.ct)["messages"]], ["coordinator"])

    def test_export_and_delete_include_messages(self):
        self.refresh()
        self.assertEqual(len(self.ok(self.call("GET", "/v2/me/export", self.rt))["messages"]), 1)
        self.ok(self.call("POST", "/v2/me/delete", self.rt, {"confirm_email": "ravi@example.org"}))
        self.assertNotIn("LIVE#INBOX#" + self.ravi["user_id"], (Path(self.dir.name) / "store.json").read_text())


class TestInvitations(Live):
    """Invite emails the person; the admin is told plainly when that did not work."""

    def invite(self, **extra):
        v = getattr(self, "v", None) or self.setup_village()[0]
        self.v = v
        return self.ok(self.call("POST", "/v2/users", self.a, {
            "email": "thala@example.org", "name": "Thala <b>", "role": "farmer", "language": "en",
            "village_ids": [v["village_id"]], **extra}), 201)

    def test_invite_emails_the_person_in_their_language_with_no_code(self):
        result = self.invite()
        self.assertEqual(self.mail.sent[-1], ("thala@example.org",
                                                  "You have been added to Pehle · पहले में आपको जोड़ा गया है"))
        self.assertTrue(result["invite"]["emailed"])
        self.assertIn("Asha Admin added you to Pehle as a farmer for Khandauli.", result["invite"]["text"])
        self.assertIn("thala@example.org", result["invite"]["text"])
        html = self.mail.html[-1][1]
        self.assertIn("Thala &lt;b&gt;", html)
        self.assertNotIn("<b>", html)
        self.assertIsNone(re.search(r"\b\d{6}\b", result["invite"]["text"]))
        self.assertTrue(result["user"]["invite_emailed"])
        self.assertEqual(self.ok(self.call("GET", "/v2/me", self.sign_in("thala@example.org")))["user"]["status"], "active")
        self.invite(email="sita2@example.org", language="hi")
        self.assertEqual(self.mail.sent[-1][1], "पहले में आपको जोड़ा गया है · You have been added to Pehle")  # theirs first

    def test_failed_email_keeps_the_account_says_so_and_can_be_retried(self):
        send = self.mail.send_notice

        def refuse(*args, **kwargs):
            raise RuntimeError("address not verified")
        self.mail.send_notice = refuse
        result = self.invite()
        self.assertFalse(result["invite"]["emailed"])
        self.assertIn("Open Pehle".lower(), result["invite"]["text"].lower())  # text to pass on by hand
        self.assertNotIn("address not verified", str(result))
        self.mail.send_notice = send
        url = f"/v2/users/{result['user']['user_id']}/invite"
        self.assertTrue(self.ok(self.call("POST", url, self.a, {}))["invite"]["emailed"])  # no wait after a failure
        self.assertEqual(self.call("POST", url, self.a, {})[0], 429)
        self.clock[0] = EVENING.replace(hour=19)
        self.ok(self.call("POST", url, self.a, {}))
        events = [e for e in self.ok(self.call("GET", "/v2/audit", self.a))["events"] if e["action"] == "user.invite"]
        self.assertEqual([e["detail"]["emailed"] for e in events].count(False), 1)

    def test_who_can_resend_and_to_whom(self):
        invited = self.invite()["user"]
        _, farmer = self.farmer(self.v["village_id"])
        url = f"/v2/users/{invited['user_id']}/invite"
        self.assertEqual(self.call("POST", url, farmer, {})[0], 403)
        other = self.ok(self.call("POST", "/v2/villages", self.a, {"name": "Far", "district": "Agra", "state": "UP"}))["village"]
        self.ok(self.call("POST", "/v2/users", self.a, {"email": "c@example.org", "name": "C", "role": "coordinator",
                                                       "village_ids": [other["village_id"]]}))
        c = self.sign_in("c@example.org")
        self.ok(self.call("PUT", "/v2/me/consent", c, {"version": CONSENT_VERSION}))
        self.assertEqual(self.call("POST", url, c, {})[0], 403)
        token = self.sign_in("thala@example.org")
        self.ok(self.call("PUT", "/v2/me/consent", token, {"version": CONSENT_VERSION}))
        self.assertEqual(self.call("POST", url, self.a, {})[0], 400)  # already signed in


class TestHtmlEmails(Live):
    """Alert emails carry a styled HTML part next to the plain text; typed names are escaped."""

    def setUp(self):
        Live.setUp(self)
        v, z = self.setup_village()
        self.z = z
        self.ravi, self.rt = self.farmer(v["village_id"])
        self.ok(self.call("PUT", "/v2/me", self.rt, {"revision": 3, "language": "en"}))
        self.farm_row = self.ok(self.call("POST", "/v2/farms", self.a, {
            "name": "Ravi <script>alert(1)</script> farm", "village_id": v["village_id"], "zone_id": z["zone_id"],
            "owner_id": self.ravi["user_id"], "fields": [{**FIELD, "name": 'Potato "A" & <b>'}]}), 201)["farm"]

    def test_alert_email_has_html_with_tasks_and_escaped_names(self):
        import os
        os.environ["PEHLE_SITE_URL"] = "https://pehle.example.org"
        try:
            self.ok(self.call("POST", f"/v2/zones/{self.z['zone_id']}/refresh", self.a, {}))
        finally:
            del os.environ["PEHLE_SITE_URL"]
        email, html = self.mail.html[-1]
        self.assertEqual(email, "ravi@example.org")
        self.assertTrue(html.startswith("<!doctype html>"))
        self.assertIn('<html lang="en">', html)
        self.assertIn("Frost risk tonight", html)
        self.assertIn("Test forecast. No real warning.", html)  # the test forecast is labelled
        self.assertIn("Tonight&#x27;s plan", html)
        self.assertIn("Cover the crop", html)
        self.assertIn('href="https://pehle.example.org/?app=live"', html)
        self.assertNotIn("<script>", html)
        self.assertNotIn("<b>", html)
        self.assertIn("&lt;script&gt;", html)
        self.assertIn("Potato &quot;A&quot; &amp; &lt;b&gt;", html)
        self.assertNotIn("<style", html)  # inline styles only, for Gmail and Outlook
        text = self.api.inbox(self.ravi)[0]["body"]
        self.assertIn("Tonight's plan:", text)
        self.assertIn("- Cover the crop · Potato \"A\" & <b> · finish by", text)  # plain text stays plain

    def test_no_link_button_without_a_site_url_and_hindi_page(self):
        from live import notify
        _, _, html = notify.alert_email("alert", "hi", {"name": "खेत"}, {"fields": ["आलू"], "first_frost": None})
        self.assertIn('<html lang="hi">', html)
        self.assertIn("आज रात पाले का खतरा", html)
        self.assertNotIn("href=", html)

    def test_every_email_has_both_languages_with_the_readers_first(self):
        from live import notify
        farm, alert = {"name": "F"}, {"fields": ["A"], "first_frost": "2026-12-19T02:00:00+05:30"}
        person = {"name": "N", "email": "n@example.org", "role": "farmer"}
        devanagari = re.compile("[\u0900-\u097f]{3}")
        for lang, first in (("en", 'lang="en"'), ("hi", 'lang="hi"')):
            mails = [notify.alert_email(k, lang, farm, alert, farmer="R", village="V")
                     for k in ("alert", "reminder", "cleared", "coordinator")]
            mails.append(notify.invite_message({**person, "language": lang}, "Asha", ["V"]))
            for subject, text, html in mails:
                for part in (subject, text, html):
                    self.assertRegex(part, devanagari)
                    self.assertRegex(part, r"[A-Za-z]{3,} [a-z]{2,}")
                self.assertEqual(re.findall(r'<td (lang="..")', html)[0], first)
                self.assertEqual(len(re.findall(r'<td lang="(en|hi)"', html)), 2)
                self.assertEqual(text.count(notify.DIVIDER), 1)
        subject, text, html = notify.code_email("123456")
        for part in (subject, text, html):
            self.assertRegex(part, devanagari)
        self.assertEqual((html.count(">123456<"), text.count("123456")), (1, 2))

    def test_app_messages_are_kept_in_both_languages(self):
        self.ok(self.call("POST", f"/v2/zones/{self.z['zone_id']}/refresh", self.a, {}))
        message = self.ok(self.call("GET", "/v2/messages", self.rt))["messages"][0]
        self.assertIn("frost risk tonight", message["text"]["en"]["subject"])
        self.assertIn("पाले का खतरा", message["text"]["hi"]["subject"])
        self.assertEqual(message["body"], message["text"]["en"]["body"])

    def test_a_code_email_that_fails_says_so_and_does_not_use_up_a_try(self):
        send = self.mail.send_code

        def refuse(*args):
            raise RuntimeError("not verified")
        self.mail.send_code = refuse
        for _ in range(5):
            code, body = self.call("POST", "/v2/auth/code", body={"email": "ravi@example.org"})
            self.assertEqual((code, body["error"]["code"]), (502, "EMAIL_FAILED"))
        self.mail.send_code = send
        self.sign_in("ravi@example.org")

    def test_ses_gets_text_and_html_for_codes_and_alerts(self):
        from live.auth import SesMailer

        class Client:
            calls = []

            def send_email(self, **kwargs):
                self.calls.append(kwargs)

        mailer = SesMailer(Client(), "no-reply@example.org")
        mailer.send_code("ravi@example.org", "123456")
        mailer.send_notice("ravi@example.org", "Subject", "Plain", html="<p>Styled</p>")
        mailer.send_notice("ravi@example.org", "Subject", "Plain")
        code, alert, plain = (c["Message"]["Body"] for c in Client.calls)
        self.assertIn("123456", code["Text"]["Data"])
        self.assertIn("123456", code["Html"]["Data"])
        self.assertEqual((alert["Text"]["Data"], alert["Html"]["Data"]), ("Plain", "<p>Styled</p>"))
        self.assertNotIn("Html", plain)
        self.assertEqual(Client.calls[0]["Message"]["Subject"]["Charset"], "UTF-8")

    def test_gmail_sends_codes_and_alerts_but_never_to_made_up_addresses(self):
        from live.auth import GmailMailer, local_mailer
        sent = []

        class Server:
            def __init__(self, host, port, **kwargs):
                self.where = (host, port)

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def login(self, user, password):
                sent.append((self.where, user, password))

            def send_message(self, message):
                sent.append(message)

        out = io.StringIO()
        mailer = GmailMailer("pehle@gmail.com", "app-pass", stream=out, connect=Server)
        mailer.send_code("ravi@village.in", "123456")
        mailer.send_notice("ravi@village.in", "Frost · पाला", "Plain", html="<p>Styled</p>")
        mailer.send_code("farmer@example.org", "654321")
        self.assertEqual(sent[0], (("smtp.gmail.com", 465), "pehle@gmail.com", "app-pass"))
        self.assertEqual(len(sent), 4)
        self.assertIn("123456", sent[1].get_body(("plain",)).get_content())
        self.assertEqual((sent[3]["To"], sent[3]["Subject"]), ("ravi@village.in", "Frost · पाला"))
        self.assertIn("Styled", sent[3].get_body(("html",)).get_content())
        self.assertIn("654321", out.getvalue())
        self.assertNotIn("app-pass", out.getvalue())

        keys = {"GMAIL_USER": "pehle@gmail.com", "GMAIL_APP_PASSWORD": "abcd efgh ijkl mnop"}
        self.assertEqual(local_mailer(keys)[0].password, "abcdefghijklmnop")
        self.assertEqual([local_mailer({})[0].kind, local_mailer(keys, outbox="box")[0].kind,
                          local_mailer({**keys, "GMAIL_USER": "pehle"})[0].kind], ["console"] * 3)


class TestDemoSignIn(Live):
    """Judges and visitors look around without an account, each in a sealed copy."""

    def setUp(self):
        Live.setUp(self)
        from live.photos import LocalPhotos
        self.api.photos = LocalPhotos(Path(self.dir.name) / "photos")
        v, z = self.setup_village()
        self.ravi, self.rt = self.farmer(v["village_id"])
        self.real_farm = self.farm(v["village_id"], z["zone_id"], self.ravi["user_id"])
        self.before = self.real()
        self.mails = len(self.mail.sent)

    def real(self):
        return {k: v for k, v in self.store.data.items() if k[0].startswith("LIVE#")}

    def guest(self, role="farmer", token=None, language="en"):
        return self.ok(self.call("POST", "/v2/auth/guest", token, {"role": role, "language": language}), 201)

    def test_farmer_sees_an_alert_and_admin_sees_the_same_district(self):
        farmer = self.guest()
        self.assertEqual((farmer["user"]["role"], farmer["user"]["guest"]), ("farmer", "farmer"))
        farm = self.ok(self.call("GET", "/v2/farms", farmer["token"]))["farms"][0]
        self.assertNotIn("expires_at", farm)
        night = self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", farmer["token"]))
        self.assertTrue(night["at_risk"] and night["simulated"])
        self.ok(self.call("PUT", f"/v2/farms/{farm['farm_id']}/alert/opened", farmer["token"], {}))
        admin = self.guest("admin", farmer["token"])
        self.assertEqual(self.call("GET", "/v2/me", farmer["token"])[0], 401)  # one side at a time
        board = self.ok(self.call("GET", "/v2/board", admin["token"]))
        self.assertEqual((board["counts"]["farms"], board["counts"]["opened"], board["counts"]["requests"]), (2, 1, 1))
        back = self.guest("farmer", admin["token"])
        self.assertTrue(self.ok(self.call("GET", "/v2/messages", back["token"]))["messages"])

    def test_a_visitor_never_reaches_real_people_or_another_visitor(self):
        one, two = self.guest("admin"), self.guest("admin")
        t = one["token"]
        seen = str([self.ok(self.call("GET", p, t)) for p in
                    ("/v2/users", "/v2/farms", "/v2/board", "/v2/audit", "/v2/villages", "/v2/zones", "/v2/me/export")])
        self.assertNotIn("ravi@example.org", seen)
        self.assertNotIn(self.real_farm["farm_id"], seen)
        other = self.ok(self.call("GET", "/v2/farms", two["token"]))["farms"][0]["farm_id"]
        self.assertNotIn(other, seen)
        for path in (self.real_farm["farm_id"], other):
            self.assertEqual(self.call("GET", f"/v2/farms/{path}", t)[0], 404)
        self.assertEqual(self.call("DELETE", f"/v2/users/{self.ravi['user_id']}", t)[0], 404)
        # Everything an admin can do, done: the real records stay exactly as they were.
        people = self.ok(self.call("GET", "/v2/users", t))["users"]
        for person in people:
            if person["role"] == "farmer":
                self.ok(self.call("DELETE", f"/v2/users/{person['user_id']}", t))
        invite = self.ok(self.call("POST", "/v2/users", t, {"email": "stranger@example.org", "name": "S", "role": "admin"}), 201)
        self.assertEqual((invite["invite"]["emailed"], invite["invite"]["off"]), (False, True))
        self.ok(self.call("PUT", "/v2/settings", t, {"revision": 1, "email_alerts": True}))
        for zone in self.ok(self.call("GET", "/v2/zones", t))["zones"]:
            self.ok(self.call("PUT", f"/v2/zones/{zone['zone_id']}", t, {"revision": zone["revision"], "weather": "practice"}))
        self.assertEqual(self.real(), self.before)
        self.assertEqual(len(self.mail.sent), self.mails)  # and nobody was emailed
        self.assertEqual(len(self.ok(self.call("GET", "/v2/farms", two["token"]))["farms"]), 2)

    def test_real_and_demo_tokens_do_not_mix(self):
        token = self.guest("admin")["token"]
        _, guest_id, inner = token.split(".", 2)
        self.assertEqual(self.call("GET", "/v2/me", inner)[0], 401)  # worthless outside its copy
        self.assertEqual(self.call("GET", "/v2/me", f"guest.{guest_id}.{self.rt}")[0], 401)
        self.assertEqual(self.call("GET", "/v2/me", f"guest.{'0' * 24}.{inner}")[0], 401)
        self.assertEqual(self.ok(self.call("GET", "/v2/me", self.rt))["user"]["email"], "ravi@example.org")
        started = self.guest("admin", self.a)  # a signed-in real admin gets a fresh copy, not their own data
        self.assertEqual(started["user"]["email"], "admin@example.org")
        self.assertEqual(len(self.ok(self.call("GET", "/v2/users", started["token"]))["users"]), 4)

    def test_everything_expires_and_photos_stay_in_the_copy(self):
        farmer = self.guest()
        farm = self.ok(self.call("GET", "/v2/farms", farmer["token"]))["farms"][0]["farm_id"]
        photo = self.ok(self.call("POST", f"/v2/farms/{farm}/photos", farmer["token"], jpeg()), 201)["photo"]["photo_id"]
        self.assertEqual(self.call("GET", f"/v2/farms/{farm}/photos/{photo}", farmer["token"])[0], 200)
        folders = [p.name for p in (Path(self.dir.name) / "photos").iterdir()]
        self.assertTrue(folders and all(name.startswith("guest-") for name in folders), folders)
        rows = [v for k, v in self.store.data.items() if k[0].startswith("GUEST")]
        self.assertGreater(len(rows), 20)
        limit = time.time() + 24 * 3600 + 5
        self.assertTrue(all(0 < r["expires_at"] <= limit for r in rows))
        for key, row in self.store.data.items():
            if key[0] == "GUESTS":
                row["expires_at"] = 1
        self.assertEqual(self.call("GET", "/v2/me", farmer["token"])[0], 401)

    def test_switch_limits_and_bad_input(self):
        from live import guest
        self.assertEqual(self.call("POST", "/v2/auth/guest", None, {"role": "coordinator"})[0], 400)
        limit, guest.MAX_OPEN = guest.MAX_OPEN, 1
        try:
            token = self.guest()["token"]
            self.assertEqual(self.call("POST", "/v2/auth/guest", None, {"role": "admin"})[0], 503)
            self.guest("admin", token)  # changing sides needs no new copy
        finally:
            guest.MAX_OPEN = limit
        self.api.guests = False
        self.assertEqual(self.call("POST", "/v2/auth/guest", None, {"role": "farmer"})[0], 404)


class TestPracticeWeather(Live):
    """A simulated cold night per zone, for training and videos. Accounts and farms stay real."""

    def setUp(self):
        super().setUp()
        self.kind[0] = "mild"  # the real provider says: no frost
        v, z = self.setup_village()
        self.z = z
        self.ravi, self.rt = self.farmer(v["village_id"])
        self.farm_row = self.farm(v["village_id"], z["zone_id"], self.ravi["user_id"])
        self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))

    def tonight(self):
        return self.ok(self.call("GET", f"/v2/farms/{self.farm_row['farm_id']}/tonight", self.rt))

    def weather(self, mode, revision, token=None):
        return self.call("PUT", f"/v2/zones/{self.z['zone_id']}", token or self.a, {"revision": revision, "weather": mode})

    def test_switching_to_practice_alerts_with_labels_then_back_to_real_clears(self):
        self.assertFalse(self.tonight()["at_risk"])
        result = self.ok(self.weather("practice", 1))
        self.assertEqual(result["zone"]["weather"], "practice")
        self.assertTrue(result["refresh"]["fetched"])
        night = self.tonight()
        self.assertTrue(night["at_risk"])
        self.assertTrue(night["simulated"])
        self.assertEqual(night["forecast_source"], "Practice forecast: simulated cold night")
        self.assertTrue(night["alert"]["simulated"])
        subject = [s for e, s in self.mail.sent if e == "ravi@example.org" and not s.isdigit()][-1]
        self.assertTrue(subject.startswith("[अभ्यास]"))  # Ravi reads Hindi; the email says it is practice
        self.ok(self.call("PUT", "/v2/me", self.rt, {"revision": 3, "language": "en"}))
        body = self.api.inbox(self.ravi)[0]["body"]
        self.assertIn("यह अभ्यास है", body)  # written when it was sent, in Hindi
        from live import notify
        _, english = notify.alert_message("alert", "en", self.farm_row, night["alert"])
        self.assertIn("Practice weather: a simulated cold night for training. Not a real warning.", english)
        board = self.ok(self.call("GET", "/v2/board", self.a))
        self.assertTrue(board["farms"][0]["simulated"])
        self.assertEqual(self.ok(self.call("GET", "/v2/zones", self.a))["zones"][0]["weather"], "practice")
        self.ok(self.weather("real", 2))
        night = self.tonight()
        self.assertNotEqual(night["forecast_source"], "Practice forecast: simulated cold night")
        self.assertFalse(night["at_risk"])
        self.assertEqual(night["alert"]["status"], "cleared")
        actions = [e["action"] for e in self.ok(self.call("GET", "/v2/audit", self.a))["events"]]
        self.assertEqual(actions.count("zone.weather"), 2)

    def alert_emails(self):
        return [s for e, s in self.mail.sent if e == "ravi@example.org" and "पाले का खतरा" in s]

    def test_every_time_the_risk_comes_back_the_farmer_is_told_again(self):
        for round_ in (1, 2, 3, 4):
            self.ok(self.weather("practice", 2 * round_ - 1))
            night = self.tonight()
            self.assertEqual(len(self.alert_emails()), round_)
            self.assertIsNone(night["alert"]["opened_at"])  # unread again, even if the last one was read
            self.assertTrue(night["alert"]["emailed_at"])
            self.ok(self.call("POST", f"/v2/zones/{self.z['zone_id']}/refresh", self.a, {}))
            self.assertEqual(len(self.alert_emails()), round_)  # the same risk again is not a new alert
            self.ok(self.call("PUT", f"/v2/farms/{self.farm_row['farm_id']}/alert/opened", self.rt, {}))
            self.ok(self.weather("real", 2 * round_))
        kinds = [m["kind"] for m in self.ok(self.call("GET", "/v2/messages", self.rt))["messages"]]
        self.assertEqual((kinds.count("alert"), kinds.count("cleared")), (4, 4))

    def test_a_real_forecast_that_keeps_changing_stops_emailing_but_not_the_app(self):
        from live import api as module
        original, limit = module.tonight, module.ALERT_EMAILS_PER_NIGHT
        module.tonight = lambda *a: {**original(*a), "simulated": False}
        try:
            for _ in range(limit + 2):
                for kind in ("cold", "mild"):
                    self.kind[0] = kind
                    self.ok(self.call("POST", f"/v2/zones/{self.z['zone_id']}/refresh", self.a, {}))
                    self.clock[0] += timedelta(minutes=11)
        finally:
            module.tonight = original
        self.assertEqual(len(self.alert_emails()), limit)
        kinds = [m["kind"] for m in self.ok(self.call("GET", "/v2/messages", self.rt))["messages"]]
        self.assertEqual(kinds.count("alert"), limit + 2)

    def test_only_admins_switch_and_values_are_checked(self):
        self.assertEqual(self.weather("practice", 1, self.rt)[0], 403)
        self.assertEqual(self.weather("sunny", 1)[0], 400)
        self.assertEqual(self.weather("practice", 9)[0], 409)
        self.assertEqual(self.ok(self.weather("real", 1))["refresh"], None)  # unchanged: no refetch


class TestCropRules(Live):
    URL = "/v2/crops/potato/green_foliage"

    def potato(self, token=None):
        crops = self.ok(self.call("GET", "/v2/crops", token or self.a))["crops"]
        return next(c for c in crops if (c["crop"], c["stage"]) == ("potato", "green_foliage"))

    def test_new_version_changes_tonight_and_keeps_history(self):
        v, z = self.setup_village()
        ravi, rt = self.farmer(v["village_id"])
        farm = self.farm(v["village_id"], z["zone_id"], ravi["user_id"])
        self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))
        before = self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", rt))
        self.assertEqual(next(f for f in before["fields"] if f["crop"] == "potato")["threshold_c"], 0.0)
        self.assertEqual(self.potato()["version"], 0)
        saved = self.ok(self.call("PUT", self.URL, self.a, {
            "threshold_c": -1.5, "source": "https://example.org/potato-study", "placeholder": False,
            "reason": "Local extension advice for this variety", "version": 0}))["crop"]
        self.assertEqual((saved["threshold_c"], saved["version"], saved["placeholder"]), (-1.5, 1, False))
        after = self.ok(self.call("GET", f"/v2/farms/{farm['farm_id']}/tonight", rt))
        self.assertEqual(next(f for f in after["fields"] if f["crop"] == "potato")["threshold_c"], -1.5)
        self.ok(self.call("PUT", self.URL, self.a, {"threshold_c": 0.5, "source": "", "placeholder": True,
                                                   "reason": "Back to a cautious placeholder", "version": 1}))
        history = self.ok(self.call("GET", self.URL + "/history", self.a))
        self.assertEqual([h["version"] for h in history["versions"]], [2, 1])
        self.assertEqual(history["versions"][1]["previous_threshold_c"], 0.0)
        self.assertEqual(history["original"]["threshold_c"], 0.0)
        self.assertEqual(self.potato(rt)["threshold_c"], 0.5)  # farmers read the current rule
        actions = [e["action"] for e in self.ok(self.call("GET", "/v2/audit", self.a))["events"]]
        self.assertEqual(actions.count("rule.update"), 2)

    def test_reviewed_values_need_a_source_and_only_admins_edit(self):
        good = {"threshold_c": -1.0, "source": "https://example.org/x", "placeholder": False,
                "reason": "Checked with the KVK", "version": 0}
        for change in ({"source": ""}, {"source": "http://example.org/x"}, {"source": "see a book"},
                       {"threshold_c": 9}, {"reason": "ok"}, {"placeholder": "no"}, {"extra": 1}):
            self.assertEqual(self.call("PUT", self.URL, self.a, {**good, **change})[0], 400, change)
        self.assertEqual(self.call("PUT", self.URL, self.a, {**good, "version": 3})[0], 409)
        self.assertEqual(self.call("PUT", "/v2/crops/potato/flowering", self.a, good)[0], 404)
        v, _ = self.setup_village()
        _, rt = self.farmer(v["village_id"])
        self.assertEqual(self.call("PUT", self.URL, rt, good)[0], 403)
        self.assertEqual(self.call("GET", self.URL + "/history", rt)[0], 403)
        self.ok(self.call("PUT", self.URL, self.a, {**good, "source": "", "placeholder": True}))


class TestPrivacy(Live):
    def setUp(self):
        super().setUp()
        from live.photos import LocalPhotos
        self.api.photos = LocalPhotos(Path(self.dir.name) / "photos")
        v, z = self.setup_village()
        self.ravi, self.rt = self.farmer(v["village_id"])
        self.farm_row = self.farm(v["village_id"], z["zone_id"], self.ravi["user_id"])
        self.ok(self.call("POST", f"/v2/zones/{z['zone_id']}/refresh", self.a, {}))
        self.ok(self.call("POST", f"/v2/farms/{self.farm_row['farm_id']}/photos", self.rt, jpeg()))
        self.sita, self.st = self.farmer(v["village_id"], "sita@example.org")

    def test_export_has_my_data_and_nobody_elses(self):
        data = self.ok(self.call("GET", "/v2/me/export", self.rt))
        self.assertEqual(data["profile"]["email"], "ravi@example.org")
        self.assertEqual([f["farm_id"] for f in data["farms"]], [self.farm_row["farm_id"]])
        self.assertEqual(len(data["photos"]), 1)
        self.assertEqual(len(data["nights"]), 1)
        self.assertTrue(data["nights"][0]["at_risk"])
        self.assertTrue(any(a["action"] == "photo.add" for a in data["activity"]))
        self.assertNotIn("sita@example.org", str(data))
        other = self.ok(self.call("GET", "/v2/me/export", self.st))
        self.assertEqual((other["farms"], other["photos"]), ([], []))

    def test_delete_my_account_removes_farms_photos_and_sign_in(self):
        self.assertEqual(self.call("POST", "/v2/me/delete", self.rt, {"confirm_email": "sita@example.org"})[0], 400)
        result = self.ok(self.call("POST", "/v2/me/delete", self.rt, {"confirm_email": "Ravi@Example.org"}))
        self.assertEqual((result["farms"], result["photos"]), (1, 1))
        self.assertEqual(self.call("GET", "/v2/me", self.rt)[0], 401)
        self.assertEqual(self.call("GET", f"/v2/farms/{self.farm_row['farm_id']}", self.a)[0], 404)
        self.assertFalse(any((Path(self.dir.name) / "photos").rglob("*.jpg")))
        stored = (Path(self.dir.name) / "store.json").read_text()
        self.assertNotIn("ravi@example.org", stored)
        self.assertNotIn(self.ravi["user_id"], stored)
        self.assertNotIn(self.farm_row["farm_id"], stored)
        events = self.ok(self.call("GET", "/v2/audit", self.a))["events"]
        self.assertTrue(any(e["action"] == "user.delete" and e["detail"]["by"] == "self" for e in events))
        # The email can register again as a new person.
        self.ok(self.call("POST", "/v2/users", self.a, {"email": "ravi@example.org", "name": "Ravi",
                                                       "role": "farmer", "village_ids": self.ravi["village_ids"]}), 201)

    def test_admin_deletes_a_person_but_never_the_last_admin(self):
        self.assertEqual(self.call("DELETE", f"/v2/users/{self.sita['user_id']}", self.rt)[0], 403)
        self.ok(self.call("DELETE", f"/v2/users/{self.sita['user_id']}", self.a))
        self.assertEqual(self.call("GET", "/v2/me", self.st)[0], 401)
        self.assertEqual(self.call("DELETE", f"/v2/users/{self.admin['user_id']}", self.a)[0], 400)
        self.assertEqual(self.call("POST", "/v2/me/delete", self.a, {"confirm_email": "admin@example.org"})[0], 400)

    def test_pending_people_can_export_and_withdraw(self):
        v = self.ravi["village_ids"][0]
        self.ok(self.call("POST", "/v2/auth/register", body={"email": "new@example.org", "name": "Nita",
                                                             "village_id": v, "language": "en",
                                                             "consent_version": CONSENT_VERSION}), 202)
        token = self.sign_in("new@example.org")
        self.assertEqual(self.ok(self.call("GET", "/v2/me/export", token))["profile"]["status"], "pending")
        self.ok(self.call("POST", "/v2/me/delete", token, {"confirm_email": "new@example.org"}))
        self.assertEqual(self.call("GET", "/v2/me", token)[0], 401)


def seg(marker, payload):
    return bytes((0xFF, marker)) + (len(payload) + 2).to_bytes(2, "big") + payload


def jpeg(width=4, height=3, exif=True):
    """A structurally valid JPEG with optional EXIF that carries a fake GPS tag."""
    parts = [b"\xff\xd8", seg(0xE0, b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00")]
    if exif:
        parts += [seg(0xE1, b"Exif\x00\x00GPSLatitude 27.3201"), seg(0xFE, b"taken at home")]
    parts += [seg(0xDB, b"\x00" + bytes(range(64))),
              seg(0xC0, b"\x08" + height.to_bytes(2, "big") + width.to_bytes(2, "big") + b"\x01\x01\x11\x00"),
              seg(0xDA, b"\x01\x01\x00\x00\x3f\x00"), b"\x12\x34\x56", b"\xff\xd9"]
    return b"".join(parts)


class TestPhotos(Live):
    def setUp(self):
        super().setUp()
        from live.photos import LocalPhotos
        self.api.photos = LocalPhotos(Path(self.dir.name) / "photos")
        v, z = self.setup_village()
        self.ravi, self.rt = self.farmer(v["village_id"])
        self.other, self.ot = self.farmer(v["village_id"], "sita@example.org")
        self.farm_row = self.farm(v["village_id"], z["zone_id"], self.ravi["user_id"])
        self.base = f"/v2/farms/{self.farm_row['farm_id']}/photos"

    def test_upload_strips_location_and_serves_the_photo(self):
        photo = self.ok(self.call("POST", self.base + "?field_id=A&caption=Leaves%20after%20frost", self.rt, jpeg()), 201)["photo"]
        self.assertEqual((photo["width"], photo["height"], photo["field_id"], photo["caption"]), (4, 3, "A", "Leaves after frost"))
        listed = self.ok(self.call("GET", self.base, self.rt))["photos"]
        self.assertEqual([p["photo_id"] for p in listed], [photo["photo_id"]])
        code, body = self.call("GET", f"{self.base}/{photo['photo_id']}", self.a)  # staff can view
        self.assertEqual((code, body.content_type), (200, "image/jpeg"))
        self.assertNotIn(b"GPS", body.data)
        self.assertNotIn(b"taken at home", body.data)
        self.assertTrue(body.data.startswith(b"\xff\xd8") and body.data.endswith(b"\xff\xd9"))
        self.assertEqual(body.data, jpeg(exif=False))

    def test_bad_files_and_limits(self):
        for data, why in ((b"\x89PNG\r\n\x1a\nxxxx", "png"), (b"", "empty"), (jpeg()[:-2], "cut off"),
                          (jpeg(width=5000), "too wide"), (b"\xff\xd8\xff" + b"\x00" * 10, "garbage"),
                          (b"\xff\xd8\xff" + b"\x00" * (2 * 1024 * 1024), "too big")):
            self.assertEqual(self.call("POST", self.base, self.rt, data)[0], 400, why)
        self.assertEqual(self.call("POST", self.base + "?field_id=Z", self.rt, jpeg())[0], 400)
        self.assertEqual(self.call("POST", self.base + "?caption=" + "x" * 121, self.rt, jpeg())[0], 400)
        self.assertEqual(self.call("POST", self.base + "?gps=1", self.rt, jpeg())[0], 400)
        from live import api as live_api
        live_api.PHOTOS_PER_FARM, before = 2, live_api.PHOTOS_PER_FARM
        try:
            self.ok(self.call("POST", self.base, self.rt, jpeg()))
            self.ok(self.call("POST", self.base, self.rt, jpeg()))
            self.assertEqual(self.call("POST", self.base, self.rt, jpeg())[0], 400)
        finally:
            live_api.PHOTOS_PER_FARM = before

    def test_only_the_owner_adds_and_others_cannot_see(self):
        self.assertEqual(self.call("POST", self.base, self.a, jpeg())[0], 403)  # admin views, does not add
        self.assertEqual(self.call("POST", self.base, self.ot, jpeg())[0], 404)
        photo = self.ok(self.call("POST", self.base, self.rt, jpeg()))["photo"]
        self.assertEqual(self.call("GET", self.base, self.ot)[0], 404)
        self.assertEqual(self.call("GET", f"{self.base}/{photo['photo_id']}", self.ot)[0], 404)
        self.assertEqual(self.call("GET", f"{self.base}/{photo['photo_id']}")[0], 401)

    def test_delete_by_owner_or_staff(self):
        first = self.ok(self.call("POST", self.base, self.rt, jpeg()))["photo"]
        second = self.ok(self.call("POST", self.base, self.rt, jpeg()))["photo"]
        self.assertEqual(self.call("DELETE", f"{self.base}/{first['photo_id']}", self.ot)[0], 404)
        self.ok(self.call("DELETE", f"{self.base}/{first['photo_id']}", self.rt))
        self.ok(self.call("DELETE", f"{self.base}/{second['photo_id']}", self.a))  # moderation
        self.assertEqual(self.ok(self.call("GET", self.base, self.rt))["photos"], [])
        self.assertEqual(self.call("GET", f"{self.base}/{first['photo_id']}", self.rt)[0], 404)
        self.assertFalse(any((Path(self.dir.name) / "photos").rglob("*.jpg")))
        actions = [e["action"] for e in self.ok(self.call("GET", "/v2/audit", self.a))["events"]]
        self.assertEqual(actions.count("photo.delete"), 2)

    def test_http_route_accepts_raw_jpeg_only(self):
        try:
            import local_demo
        except ImportError:
            self.skipTest("boto3 is in backend/.venv")

        class Server:
            origins = hosts = lobby = None
            live = self.api

        class Headers(dict):
            def get(self, key, default=None):
                return super().get(key.lower(), default)

        def send(content_type, data):
            headers = Headers({"content-type": content_type, "content-length": str(len(data)),
                               "authorization": "Bearer " + self.rt})
            return local_demo.route(Server, "POST", self.base, headers, lambda n: data[:n])

        self.assertEqual(send("image/jpeg", jpeg())[0], 201)
        self.assertEqual(send("image/png", jpeg())[0], 400)
        self.assertEqual(send("application/json", b"{}")[0], 400)


if __name__ == "__main__":
    unittest.main()

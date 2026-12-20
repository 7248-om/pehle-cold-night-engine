"""Live mode through the hosted Lambda adapter, against Moto: DynamoDB, S3, SES and SSM."""

import base64
import json
import os
import re
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from local_demo import BUCKET, REGION, offline_stack
from hosted_app import build_live, build_server, handle_event, handle_task
from live.testing import fake_fetcher
from tests.test_live import jpeg

SENDER = "no-reply@example.org"
SECRET = b"s" * 64


def event(method, path, token=None, body=None, raw=None, kind="application/json"):
    path, _, query = path.partition("?")
    headers = {"host": "abc.execute-api.ap-southeast-2.amazonaws.com"}
    if token:
        headers["authorization"] = "Bearer " + token
    data, b64 = None, False
    if body is not None:
        data = json.dumps(body)
    if raw is not None:
        data, b64 = base64.b64encode(raw).decode(), True
    if data is not None:
        headers["content-type"] = kind
    return {"rawPath": path, "rawQueryString": query, "headers": headers, "body": data,
            "isBase64Encoded": b64, "requestContext": {"http": {"method": method, "path": path}}}


def sent_mail():
    from moto.core import DEFAULT_ACCOUNT_ID
    from moto.ses.models import ses_backends
    return ses_backends[DEFAULT_ACCOUNT_ID][REGION].sent_messages


class HostedLiveTests(unittest.TestCase):
    def setUp(self):
        self.demo = self.enterContext(offline_stack())
        import boto3
        self.ses = boto3.client("ses", region_name=REGION)
        self.ses.verify_email_identity(EmailAddress=SENDER)
        self.live = build_live(self.demo.table, self.demo.s3, BUCKET, SECRET, SENDER, self.ses)
        self.live.fetcher = fake_fetcher("cold")
        self.server = build_server(self.demo.table, self.demo.s3, self.demo.client, BUCKET, None, live=self.live)

    def call(self, expected, *args, **kwargs):
        response = handle_event(self.server, event(*args, **kwargs))
        self.assertEqual(response["statusCode"], expected, response["body"])
        self.assertEqual(response["headers"]["X-Content-Type-Options"], "nosniff")
        if response.get("isBase64Encoded"):
            return response
        return json.loads(response["body"])

    def sign_in(self, email):
        self.call(202, "POST", "/v2/auth/code", body={"email": email})
        message = sent_mail()[-1]
        self.assertEqual((message.source, message.destinations["ToAddresses"]), (SENDER, [email]))
        code = re.search(r"\b(\d{6})\b", message.body).group(1)
        return self.call(200, "POST", "/v2/auth/verify", body={"email": email, "code": code})["token"]

    def test_first_admin_then_a_farmer_by_email_code_and_photo(self):
        self.assertEqual(handle_task(self.live, {"pehle_live": "bootstrap-admin", "email": "admin@example.org",
                                                 "name": "Asha"})["ok"], True)
        again = handle_task(self.live, {"pehle_live": "bootstrap-admin", "email": "x@example.org", "name": "X"})
        self.assertEqual(again, {"ok": False, "error": "ALREADY_SET_UP"})
        admin = self.sign_in("admin@example.org")
        self.call(200, "PUT", "/v2/me/consent", admin, {"version": self.live_consent()})
        village = self.call(201, "POST", "/v2/villages", admin, {"name": "Khandauli", "district": "Agra",
                                                                 "state": "Uttar Pradesh"})["village"]
        zone = self.call(201, "POST", "/v2/zones", admin, {"village_id": village["village_id"], "name": "Fields",
                                                           "lat": 27.32, "lon": 78.08})["zone"]
        self.call(201, "POST", "/v2/users", admin, {"email": "ravi@example.org", "name": "Ravi", "role": "farmer",
                                                   "village_ids": [village["village_id"]]})
        ravi = self.sign_in("ravi@example.org")
        self.call(200, "PUT", "/v2/me/consent", ravi, {"version": self.live_consent()})
        farm = self.call(201, "POST", "/v2/farms", ravi, {
            "name": "Ravi's farm", "village_id": village["village_id"], "zone_id": zone["zone_id"],
            "fields": [{"name": "Potato", "crop": "potato", "stage": "green_foliage", "area_acres": 1,
                        "position": "low", "value_inr": 50000}]})["farm"]

        # Scheduled refresh, as EventBridge Scheduler sends it.
        result = handle_task(self.live, {"pehle_live": "refresh"})
        self.assertTrue(result["ok"])
        tonight = self.call(200, "GET", f"/v2/farms/{farm['farm_id']}/tonight", ravi)
        self.assertTrue(tonight["at_risk"])

        path = f"/v2/farms/{farm['farm_id']}/work"
        preview = self.call(200, "POST", path + "/preview", ravi, {"limits": {"crew_hours": 8}})
        saved = self.call(200, "POST", path + "/save", ravi, {"limits": preview["limits"],
                          "strategy": "recommended", "preview": preview["preview"]})["record"]
        self.assertEqual(self.call(200, "GET", path, ravi)["records"], [saved])
        self.call(403, "GET", path, admin)

        # A photo goes in as base64 through API Gateway and comes back as base64, without EXIF.
        photo = self.call(201, "POST", f"/v2/farms/{farm['farm_id']}/photos", ravi, raw=jpeg(), kind="image/jpeg")["photo"]
        response = self.call(200, "GET", f"/v2/farms/{farm['farm_id']}/photos/{photo['photo_id']}", admin)
        self.assertEqual(response["headers"]["Content-Type"], "image/jpeg")
        data = base64.b64decode(response["body"])
        self.assertNotIn(b"GPS", data)
        stored = self.demo.s3.get_object(Bucket=BUCKET, Key=f"live-photos/{farm['farm_id']}/{photo['photo_id']}.jpg")
        self.assertEqual(stored["ServerSideEncryption"], "AES256")
        self.call(200, "DELETE", f"/v2/farms/{farm['farm_id']}/photos/{photo['photo_id']}", ravi)
        self.assertNotIn("Contents", self.demo.s3.list_objects_v2(Bucket=BUCKET, Prefix="live-photos/"))

        # Everything sits under LIVE# keys, next to (and apart from) the demo's run records.
        keys = {item["pk"].split("#")[0] for item in self.demo.table.scan()["Items"]}
        self.assertIn("LIVE", keys)
        self.call(200, "POST", "/v2/auth/sign-out", ravi, {})
        self.call(401, "GET", "/v2/me", ravi)

    def live_consent(self):
        from live.api import CONSENT_VERSION
        return CONSENT_VERSION

    def test_demo_sign_in_on_dynamodb_is_sealed_and_expires(self):
        handle_task(self.live, {"pehle_live": "bootstrap-admin", "email": "real@example.org", "name": "Asha"})
        before = [i for i in self.demo.table.scan()["Items"] if i["pk"].startswith("LIVE#")]
        guest = self.call(201, "POST", "/v2/auth/guest", body={"role": "admin"})["token"]
        people = self.call(200, "GET", "/v2/users", guest)["users"]
        self.assertNotIn("real@example.org", str(people))
        farms = self.call(200, "GET", "/v2/farms", guest)["farms"]
        photo_farm = next(f for f in farms if f["name"] == "Ramesh's farm")
        farmer = self.call(201, "POST", "/v2/auth/guest", guest, {"role": "farmer"})["token"]
        self.call(201, "POST", f"/v2/farms/{photo_farm['farm_id']}/photos", farmer, raw=jpeg(), kind="image/jpeg")
        keys = [o["Key"] for o in self.demo.s3.list_objects_v2(Bucket=BUCKET, Prefix="live-photos/")["Contents"]]
        self.assertTrue(keys and all(k.startswith("live-photos/guest-") for k in keys))
        items = self.demo.table.scan()["Items"]
        self.assertEqual([i for i in items if i["pk"].startswith("LIVE#")], before)
        self.assertTrue(all("expires_at" in i for i in items if i["pk"].startswith("GUEST")))
        self.assertEqual(len(sent_mail()), 0)
        handle_task(self.live, {"pehle_live": "refresh"})  # the nightly job looks at real farms only
        self.assertEqual([i for i in self.demo.table.scan()["Items"] if i["pk"].startswith("LIVE#CAPTURE")], [])

    def test_unknown_task_and_live_off(self):
        self.assertEqual(handle_task(self.live, {"pehle_live": "drop-table"})["ok"], False)
        self.assertEqual(handle_task(None, {"pehle_live": "refresh"})["ok"], False)

    def test_bad_configuration_is_refused(self):
        with self.assertRaises(RuntimeError):
            build_live(self.demo.table, self.demo.s3, BUCKET, b"short", SENDER, self.ses)
        with self.assertRaises(RuntimeError):
            build_live(self.demo.table, self.demo.s3, BUCKET, SECRET, "", self.ses)


class LambdaEntryTests(unittest.TestCase):
    def test_live_requests_outlive_the_demo_expiry_but_the_demo_does_not(self):
        from lambdas import hosted
        with patch.dict(os.environ, {"DEMO_EXPIRES_AT": "1", "PEHLE_LIVE": "on"}), \
                patch.object(hosted, "handle_event", return_value={"statusCode": 200}), \
                patch.object(hosted, "_get_server"):
            self.assertEqual(hosted.handler(event("GET", "/local/status"))["statusCode"], 410)
            self.assertEqual(hosted.handler(event("GET", "/v1/runs"))["statusCode"], 410)
            self.assertEqual(hosted.handler(event("GET", "/v2/me"))["statusCode"], 200)
        with patch.dict(os.environ, {"DEMO_EXPIRES_AT": "1", "PEHLE_LIVE": "off"}):
            self.assertEqual(hosted.handler(event("GET", "/v2/me"))["statusCode"], 410)

    def test_tasks_go_to_the_live_api_not_the_router(self):
        from lambdas import hosted
        server = type("S", (), {"live": None})()
        with patch.object(hosted, "_get_server", return_value=server):
            self.assertEqual(hosted.handler({"pehle_live": "refresh"}), {"ok": False, "error": "Live mode is off on this stack."})

    def test_secret_comes_from_ssm(self):
        from lambdas import hosted
        with offline_stack() as demo:
            import boto3
            boto3.client("ssm", region_name=REGION).put_parameter(
                Name="/pehle/live/secret", Type="SecureString", Value="k" * 64)
            with patch.dict(os.environ, {"PEHLE_LIVE": "on", "PEHLE_S3_BUCKET": BUCKET, "PEHLE_MAIL_FROM": SENDER,
                                         "AWS_DEFAULT_REGION": REGION}):
                live = hosted._live(demo.table, demo.s3)
            self.assertEqual(live.auth.secret, b"k" * 64)
            with patch.dict(os.environ, {"PEHLE_LIVE": "off"}):
                self.assertIsNone(hosted._live(demo.table, demo.s3))


if __name__ == "__main__":
    unittest.main()

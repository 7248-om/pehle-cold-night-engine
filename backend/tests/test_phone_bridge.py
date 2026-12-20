"""The Mac helper that passes hosted alerts to one phone. Offline, against the real live API."""
import json
import unittest

from test_live import Live

from phone_bridge import Bridge, Refused


class TestPhoneBridge(Live):
    def setUp(self):
        super().setUp()
        village, zone = self.setup_village()
        self.zone = zone["zone_id"]
        user, self.token = self.farmer(village["village_id"])
        self.farm(village["village_id"], self.zone, user["user_id"])
        self.sent = {}

    def site(self, method, path, body=None):
        status, reply = self.call(method, "/v2" + path, self.token, body)
        if status >= 300:
            raise Refused(status, reply["error"]["message"])
        return json.loads(json.dumps(reply))

    def weather(self, kind):
        self.kind[0] = kind
        self.clock[0] = self.clock[0].replace(minute=self.clock[0].minute + 5)
        self.ok(self.call("POST", f"/v2/zones/{self.zone}/refresh", self.a))

    def test_each_new_alert_is_sent_once_and_again_if_the_risk_returns(self):
        self.weather("mild")
        bridge = Bridge(self.site, self.sent.__setitem__)
        self.assertEqual((bridge.check(), self.sent), ([], {}))
        self.weather("cold")
        self.assertEqual(bridge.check(), ["Ravi's farm"])
        self.assertEqual((bridge.check(), len(self.sent)), ([], 1))
        self.assertIn("Ravi's farm", next(iter(self.sent.values())))
        self.weather("mild")
        self.assertEqual((bridge.check(), len(self.sent)), ([], 1))
        self.weather("cold")
        self.assertEqual((bridge.check(), len(self.sent)), (["Ravi's farm"], 2))

    def test_an_alert_from_before_it_started_is_not_sent_by_itself(self):
        self.weather("cold")
        bridge = Bridge(self.site, self.sent.__setitem__)
        self.assertEqual(bridge.check(send=False), ["Ravi's farm"])
        self.assertEqual((bridge.check(), self.sent), ([], {}))

    def test_an_admin_sign_in_never_sends_other_peoples_alerts(self):
        self.weather("cold")
        self.token = self.a
        self.assertEqual((Bridge(self.site, self.sent.__setitem__).check(), self.sent), ([], {}))


if __name__ == "__main__":
    unittest.main()

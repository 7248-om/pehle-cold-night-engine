from datetime import timedelta
from test_live import Live


class TestWork(Live):
    def setUp(self):
        super().setUp()
        v, z = self.setup_village()
        owner, self.token = self.farmer(v["village_id"])
        self.f = self.farm(v["village_id"], z["zone_id"], owner["user_id"])
        self.path = "/v2/farms/" + self.f["farm_id"] + "/work"
        self.api.refresh(z)
        self.settings = {"people": 2, "crew_hours": 10, "pump_hours": 10}

    def post(self, op, **body):
        return self.call("POST", self.path + "/" + op, self.token, body)

    def save_plan(self):
        preview = self.ok(self.post("preview", limits=self.settings))
        return self.ok(self.post("save", limits=self.settings, strategy="recommended",
                                 preview=preview["preview"]))["record"]

    def test_owner_can_get_first_forecast_without_triggering_broadcast(self):
        self.clock[0] += timedelta(days=1)
        path = self.path.replace("/work", "/forecast")
        before = len(self.mail.sent)
        self.assertEqual(self.call("POST", path, self.a, {})[0], 403)
        self.assertTrue(self.ok(self.call("POST", path, self.token, {}))["fetched"])
        self.assertFalse(self.ok(self.call("POST", path, self.token, {}))["fetched"])
        self.assertEqual(len(self.mail.sent), before)
        self.ok(self.post("preview", limits={}))

    def test_scope_and_constraints(self):
        _, other = self.farmer(self.f["village_id"], "other@example.org")
        self.assertEqual(self.call("GET", self.path, other)[0], 404)
        self.assertEqual(self.call("GET", self.path, self.a)[0], 403)
        p = self.ok(self.post("preview", limits={**self.settings, "outage": {"start": 0, "end": 10}}))
        self.assertTrue(p["simulated"])
        self.assertTrue(all(not x or x["pump_h"] == 0 for x in p["plans"].values()))
        p = self.ok(self.post("preview", limits={"target": 1, "cloth_fields": 0, "diesel_l": 0}))
        self.assertIsNone(p["plans"]["budget"])
        self.assertEqual(self.post("preview", limits={"people": 0})[0], 400)
        self.assertEqual(self.post("save", limits={}, preview="old", strategy="recommended")[0], 409)
        self.assertEqual(self.ok(self.call("GET", self.path, self.token))["records"], [])

    def test_replan_morning_export_and_erase(self):
        r = self.save_plan()
        job = r["tasks"][0]
        change = dict(field_id=job["field_id"], revision=r["revision"], key=r["key"])
        self.ok(self.post("complete", **change))
        updated = self.save_plan()
        done = [t for t in updated["tasks"] if t.get("done_at")]
        self.assertEqual([t["field_id"] for t in done], [job["field_id"]])
        self.assertEqual(len({t["field_id"] for t in updated["tasks"]}), len(updated["tasks"]))
        observation = dict(key=r["key"], revision=updated["revision"],
                           observations={f["field_id"]: "clear" for f in r["fields"]})
        self.assertEqual(self.post("observe", **observation)[0], 400)
        self.clock[0] += timedelta(hours=14)
        self.ok(self.post("observe", **observation))
        self.assertEqual(self.post("observe", **observation)[0], 409)
        data = self.ok(self.call("GET", "/v2/me/export", self.token))
        self.assertEqual(data["work"][0]["observations"], observation["observations"])
        self.ok(self.call("POST", "/v2/me/delete", self.token, {"confirm_email": "ravi@example.org"}))
        self.assertFalse(self.store.query("LIVE#WORK#" + self.f["owner_id"]))

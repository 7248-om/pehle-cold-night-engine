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
        row = self.store.get("LIVE#WORK#" + self.f["owner_id"], r["key"])
        self.store.put({**row, "simulated": False})  # a real night waits for 6 AM
        self.assertEqual(self.post("observe", **observation)[0], 400)
        self.clock[0] += timedelta(hours=14)
        self.ok(self.post("observe", **observation))
        self.assertEqual(self.post("observe", **observation)[0], 409)
        data = self.ok(self.call("GET", "/v2/me/export", self.token))
        self.assertEqual(data["work"][0]["observations"], observation["observations"])
        self.ok(self.call("POST", "/v2/me/delete", self.token, {"confirm_email": "ravi@example.org"}))
        self.assertFalse(self.store.query("LIVE#WORK#" + self.f["owner_id"]))

    def test_practice_night_can_skip_to_the_morning_check(self):
        r = self.save_plan()
        self.assertTrue(r["simulated"])
        seen = {f["field_id"]: "changes" for f in r["fields"]}
        saved = self.ok(self.post("observe", key=r["key"], revision=r["revision"], observations=seen))["record"]
        self.assertEqual((saved["observations"], saved["night"]), (seen, r["night"]))
        self.assertTrue(saved["observed_at"])

    def test_setup_step_people_pump_times_and_pump_stopping(self):
        ask = {"people": 3, "hours_each": 2, "pump": [{"start": 3, "end": 10}]}
        p = self.ok(self.post("preview", limits=ask))
        self.assertEqual((p["limits"]["crew_hours"], p["limits"]["pump_hours"]), (6, 7))
        self.assertEqual(p["pump"], [{"from": "2026-12-19T00:00:00+05:30", "to": "2026-12-19T07:00:00+05:30"}])
        p = self.ok(self.post("preview", limits={**ask, "outage": {"start": 4, "end": 6}}))
        self.assertEqual([(w["from"][11:16], w["to"][11:16]) for w in p["pump"]], [("00:00", "01:00"), ("03:00", "07:00")])
        self.assertEqual(p["limits"]["pump_hours"], 5)
        self.assertEqual(p["outage"]["from"][11:16], "01:00")
        self.assertEqual(self.ok(self.post("preview", limits={**ask, "people": 0}))["plans"]["recommended"]["tasks"], [])
        for bad in ([{"start": 5, "end": 5}], [{"start": 4, "end": 6}, {"start": 5, "end": 8}], "all", [3]):
            self.assertEqual(self.post("preview", limits={"pump": bad})[0], 400)

    def test_saved_plan_keeps_reasons_evidence_and_earlier_plans(self):
        self.settings = {"people": 1, "hours_each": 1, "pump": []}
        first = self.save_plan()
        self.assertTrue(first["skipped"])
        for s in first["skipped"]:
            self.assertNotIn("simulation", s["text_en"])
            self.assertNotIn("Field " + s["field_id"], s["text_en"])
            self.assertIn(s["name"], s["text_en"] + s["text_hi"])
        potato = next(f for f in first["fields"] if f["crop"] == "potato")
        self.assertEqual((potato["name"], potato["models_met"], potato["model_count"]), ("Potato plot", 2, 2))
        self.assertTrue(potato["source"].startswith("https://"))
        self.settings = {"people": 2, "crew_hours": 10, "pump_hours": 10}
        second = self.save_plan()
        self.assertEqual([h["plan_id"] for h in second["history"]], ["P1", "P2"])
        self.assertEqual(second["history"][0]["tasks"], [])
        self.assertTrue(second["history"][1]["tasks"][0]["cost_inr"])

    def test_morning_check_opens_without_a_saved_plan(self):
        farm = "/v2/farms/" + self.f["farm_id"]
        self.ok(self.call("GET", farm + "/tonight", self.token))
        self.ok(self.call("PUT", farm + "/alert/opened", self.token, {}))
        self.assertEqual(self.ok(self.call("GET", self.path, self.token))["records"], [])
        self.clock[0] += timedelta(hours=14)
        r = self.ok(self.call("GET", self.path, self.token))["records"][0]
        self.assertEqual((r["revision"], r["tasks"], r["night"]), (0, [], "2026-12-18"))
        self.assertTrue(r["alert"]["opened_at"])
        body = dict(key=r["key"], revision=0, observations={f["field_id"]: "changes" for f in r["fields"]})
        saved = self.ok(self.post("observe", **body))["record"]
        self.assertEqual((saved["revision"], saved["alert"]["status"]), (1, "active"))
        self.assertEqual(self.post("observe", **body)[0], 409)
        self.assertEqual(len(self.ok(self.call("GET", self.path, self.token))["records"]), 1)


class TestWhatIf(Live):
    def setUp(self):
        super().setUp()
        v, z = self.setup_village()
        owner, self.token = self.farmer(v["village_id"])
        self.f = self.farm(v["village_id"], z["zone_id"], owner["user_id"])
        self.path = "/v2/farms/" + self.f["farm_id"] + "/what-if/"
        self.v, self.z = v, z

    def view(self, path, token=None):
        return self.call("GET", self.path + path, token or self.token)

    def test_views_use_the_farms_own_fields_and_save_nothing(self):
        self.assertEqual(self.ok(self.view("plan"))["status"], "no_forecast")
        self.api.refresh(self.z)
        plan = self.ok(self.view("plan?crew_hours=8&pump_hours=6&conservative=true"))
        self.assertEqual(sorted(f["name"] for f in plan["fields"]), ["Potato plot", "Wheat"])
        self.assertEqual(plan["plan"]["resources"], {"crew_hours": 8, "pump_hours": 6})
        self.assertTrue(plan["simulated"])
        data = self.ok(self.view("compare?target=1&pump_down=01:00-03:00"))
        self.assertEqual([s["strategy"] for s in data["strategies"]], ["recommended", "budget", "conservative"])
        nights = self.ok(self.view("nights"))
        self.assertEqual([n["status"] for n in nights["nights"]], ["ok", "missing_forecast"])
        self.assertEqual(len(nights["choices"]), 4)
        self.assertEqual(self.store.query("LIVE#WORK#" + self.f["owner_id"]), [])

    def test_scope_and_bad_options(self):
        self.api.refresh(self.z)
        _, other = self.farmer(self.v["village_id"], "other@example.org")
        self.assertEqual(self.view("plan", other)[0], 404)
        self.assertEqual(self.view("plan", self.a)[0], 200)
        for path in ("plan?crew_hours=25", "plan?crew_hours=x", "plan?target=1", "compare?pump_down=1-2",
                     "compare?target=3", "nights?nights=2020-01-01", "plan?conservative=maybe"):
            self.assertEqual(self.view(path)[0], 400, path)
        self.assertEqual(self.view("else")[0], 404)


class TestPlantCheck(Live):
    def test_only_signed_in_people_can_ask_and_the_key_has_a_limit(self):
        from plant_check import PlantError
        from live.api import PLANT_PER_HOUR
        self.assertEqual(self.call("GET", "/v2/plant-check")[0], 401)
        self.assertFalse(self.ok(self.call("GET", "/v2/plant-check", self.a))["on"])
        self.assertEqual(self.call("POST", "/v2/plant-check", self.a, {})[0], 503)
        asked = []

        class Checker:
            def check(self, body):
                asked.append(body)
                if body.get("crop") == "busy":
                    raise PlantError(503, "AI_BUSY", "The AI is busy. Try again in a minute.")
                return {"reply": "ok"}
        self.api.plant = Checker()
        self.assertTrue(self.ok(self.call("GET", "/v2/plant-check", self.a))["on"])
        status, body = self.call("POST", "/v2/plant-check", self.a, {"crop": "busy"})
        self.assertEqual((status, body["error"]["code"]), (503, "AI_BUSY"))
        for _ in range(PLANT_PER_HOUR - 1):
            self.assertEqual(self.ok(self.call("POST", "/v2/plant-check", self.a, {"crop": "potato"})), {"reply": "ok"})
        self.assertEqual(self.call("POST", "/v2/plant-check", self.a, {"crop": "potato"})[0], 429)
        self.assertEqual(len(asked), PLANT_PER_HOUR)

    def test_phone_message_status_is_shown_to_the_owner_only(self):
        v, z = self.setup_village()
        owner, token = self.farmer(v["village_id"])
        farm = self.farm(v["village_id"], z["zone_id"], owner["user_id"])
        sent = {}
        self.api.phone = lambda key, text: sent.update({key: text})
        self.api.phone_status = lambda key: {"channel": "messages", "status": "accepted"} if key in sent else None
        self.api.refresh(z)
        path = "/v2/farms/" + farm["farm_id"] + "/tonight"
        self.assertEqual(self.ok(self.call("GET", path, token))["message"]["status"], "accepted")
        self.assertNotIn("message", self.ok(self.call("GET", path, self.a)))
        self.assertEqual(len(sent), 1)

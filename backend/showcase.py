"""Run the judging walkthrough in a fresh Moto sandbox, without a server."""
import os
from unittest.mock import patch

import boto3
from local_demo import LocalAPI, Problem, Run, advance, offline_stack
from lambdas import evaluate_night, ingest_forecast
from pehle_engine.transactions import new_alert


def check(condition, message):
    if not condition:
        raise RuntimeError(message)


def compare_nights(demo, api):
    # An empty alert partition keeps computed results separate from the phone fixtures.
    run = Run("computed")
    demo.table.put_item(Item={**run.meta, "state": "READY"})

    def process(result):
        decision = next(d for d in result["decisions"] if d["audience"] == "farmer")
        if not decision["should_alert"] or decision["timing_state"] != "OPEN":
            return
        night = decision["first_crossing"][:10]
        alert = {"alert_id": "F07." + night, "farmer_id": "F07", "audience": "farmer",
                 "send_time": result["as_of"], "status": "PENDING"}
        api.write_once(run.key("ALERT", **alert),
                       new_alert(run, alert, night, result["zone_id"], "F07"))

    with patch.dict(os.environ, FORECAST_SOURCE_MODE="snapshot"):
        snapshot = ingest_forecast.handler({"as_of": "2026-12-17T21:00:00+05:30"})
    warm = evaluate_night.handler(snapshot)
    process(warm)
    check(not any(d["should_alert"] for d in warm["decisions"]), "Unexpected December trigger")
    check(not list(demo.rows(run, "ALERT")), "Unexpected farmer alert")
    print(f"December forecast | {warm['assessment']['air_min_c']}°C air minimum | zero triggers")
    for _ in range(2):
        process(evaluate_night.handler({"scenario": "community.demo", "as_of": "2026-01-14T21:15:00+05:30"}))
    check(len(list(demo.rows(run, "ALERT"))) == len(list(demo.rows(run, "AUDIT"))) == 1,
          "Expected one farmer alert and one audit event")
    print("Synthetic January forecast | processed twice → one stored farmer alert")


def main():
    print(f"AWS SDK for Python (Boto3 {boto3.__version__}) | Moto emulates S3 and DynamoDB")
    with offline_stack() as demo:
        calls = []
        for client in (demo.s3, demo.client):
            client.meta.events.register("before-call.*.*", lambda model, **kw: calls.append(model.name))
        run = Run("review")
        demo.seed(run, "community.forecast")
        api = LocalAPI(demo)
        compare_nights(demo, api)
        print("Forecast-driven community replay")

        def request(actor, method, path, body=None):
            auth = "Bearer " + api.session(run, actor)["token"]
            return api.request(method, f"/v1/runs/review/{path}", auth, body)[1]

        def stock():
            return next(s["quantity"] for s in demo.rows(run, "STOCK") if s["point_id"] == "P1")

        dashboard = request("C1", "GET", "dashboard")
        before = dashboard["confirmed"]
        check((dashboard["total"], dashboard["community_size"]) == (8, 10), "Unexpected alert count")
        print("10 farmers screened | 8 alerts | 2 below threshold")
        request("F07", "PUT", "alerts/A07/confirmation", {"farmer_id": "F07"})
        after = request("C1", "GET", "dashboard")["confirmed"]
        check((before, after) == (0, 1), "Confirmation failed")
        print(f"Sita reviewed the advisory | {before} → {after} confirmations out of 8")
        for clock in ("2026-01-15T00:00:00+05:30", "2026-01-15T03:00:00+05:30"):
            result = advance(demo, run, clock)
        for d in result["decisions"]:
            print(f"Market | {d['audience']:10} | first crossing {d['first_crossing'][11:16]} IST")
        check({d["audience"]: d["first_crossing"][11:16] for d in result["decisions"]} ==
              {"farmer": "21:00", "shelter": "00:00", "volunteer": "03:00"}, "Unexpected crossing")
        start = stock()
        for actor in ("V1", "V2"):
            try:
                request(actor, "PUT", "bundles/B1/claim", {"volunteer_id": actor})
            except Problem as exc:
                if actor != "V2" or exc.status != 409:
                    raise
                alternative = exc.body["error"]["alternative_bundle_id"]
                check(alternative == "B2", "Expected B2 reroute")
                print(f"B1 reserved by V1 | V2 gets HTTP 409 and an offer of {alternative}")
            else:
                check(actor == "V1", "Duplicate reservation")
        check(start == 10 and stock() == 5 and len(list(demo.rows(run, "CLAIM"))) == 1, "Inventory mismatch")
        print(f"Market hall | {start} → {stock()} blankets | one reservation")
        for name in ("PutObject", "GetObject", "TransactWriteItems"):
            check(name in calls, f"Missing SDK operation {name}")
            print(f"{name} × {calls.count(name)}")
        print("PASS | Simulated night · local SDK calls · no cloud deployment")


if __name__ == "__main__":
    main()

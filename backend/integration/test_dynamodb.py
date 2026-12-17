"""Exercise DynamoDB request shapes against Moto, never a cloud account."""

import json
import sys
import unittest
from pathlib import Path

import boto3
from botocore.exceptions import ClientError
from moto import mock_aws

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from pehle_engine.storage import Run
from pehle_engine.transactions import claim, confirm, new_alert, transact_items

SEED = json.loads((ROOT / "data/community.demo.json").read_text())
NOW = SEED["as_of"]


@mock_aws
class DynamoTests(unittest.TestCase):
    def setUp(self):
        self.client = boto3.client("dynamodb", region_name="ap-south-1")
        db = boto3.resource("dynamodb", region_name="ap-south-1")
        self.table = db.create_table(
            TableName="pehle-test", BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[{"AttributeName": k, "AttributeType": "S"} for k in ("pk", "sk")],
            KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"},
                       {"AttributeName": "sk", "KeyType": "RANGE"}])
        self.run = Run("R1")
        self.table.put_item(Item={**self.run.meta, "state": "READY"})

    def commit(self, plan):
        self.client.transact_write_items(TransactItems=transact_items(self.table.name, plan))

    def rejected(self, plan):
        with self.assertRaises(ClientError) as exc:
            self.commit(plan)
        self.assertEqual(exc.exception.response["Error"]["Code"], "TransactionCanceledException")
        self.assertIn("ConditionalCheckFailed", str(exc.exception))

    def rows(self, kind):
        return self.table.query(**self.run.collection(kind))["Items"]

    def test_workflow_writes_once_and_confirmation_wins_race(self):
        states = json.loads((ROOT.parent / "infra/escalation_workflow.asl.json").read_text())["States"]
        for alert in SEED["alerts"]:
            self.table.put_item(Item=self.run.item("ALERT", alert))

        def step(name, alert_id):
            params = dict(states[name]["Parameters"])
            params.update(TableName=self.table.name, Key={
                "pk": {"S": self.run.pk}, "sk": {"S": "ALERT#" + alert_id}})
            params["ExpressionAttributeValues"] = {**params["ExpressionAttributeValues"], ":at": {"S": NOW}}
            self.client.update_item(**params)

        rejected = self.client.exceptions.ConditionalCheckFailedException
        for key in ("A07", "A08", "A09"):
            step("SendInitialAlert", key)
            with self.assertRaises(rejected):
                step("SendInitialAlert", key)
        self.commit(confirm(self.run, "A07", "F07", NOW))
        with self.assertRaises(rejected):
            step("RemindOnce", "A07")
        for key in ("A08", "A09"):
            step("RemindOnce", key)
            with self.assertRaises(rejected):
                step("RemindOnce", key)
        self.commit(confirm(self.run, "A08", "F08", NOW))
        with self.assertRaises(rejected):
            step("FlagAndNotifyCoordinator", "A08")
        step("FlagAndNotifyCoordinator", "A09")
        with self.assertRaises(rejected):
            step("FlagAndNotifyCoordinator", "A09")

    def test_forecast_query_filters_future_zone_and_run(self):
        for run in (Run("R2"), self.run):
            for zone in ("z1", "z2"):
                for at in ("2026-01-14T21:00+05:30", "2026-01-15T00:00+05:30"):
                    self.table.put_item(Item=run.item("FORECAST", {"zone_id": zone, "fetched_at": at}))
        for at, expected in (("2026-01-14T15:29Z", []), ("2026-01-14T15:45Z", ["2026-01-14T21:00+05:30"]),
                             ("2026-01-14T18:30Z", ["2026-01-15T00:00+05:30"])):
            rows = self.table.query(**self.run.latest("FORECAST", at, zone_id="z1"))["Items"]
            self.assertEqual([row["fetched_at"] for row in rows], expected)
            self.assertTrue(all(row["pk"] == "RUN#R1" and row["zone_id"] == "z1" for row in rows))

    def test_alert_dedup_and_confirmation(self):
        alert = SEED["alerts"][6]
        scope = ("2026-01-14", "agra-khandauli-01", "F07")
        self.commit(new_alert(self.run, alert, *scope))
        self.rejected(new_alert(self.run, {**alert, "alert_id": "A99"}, *scope))
        self.rejected(confirm(self.run, "A07", "F08", NOW))
        self.commit(confirm(self.run, "A07", "F07", NOW))
        self.rejected(confirm(self.run, "A07", "F07", "2026-01-14T21:20+05:30"))
        self.assertEqual([r["status"] for r in self.rows("ALERT")], ["CONFIRMED"])
        self.assertEqual(len(self.rows("CONFIRM")), 1)
        self.assertEqual(len(self.rows("AUDIT")), 2)

    def seed_bundle(self, quantity):
        bundle = SEED["bundles"][0]
        self.table.put_item(Item=self.run.item("STOCK", {**SEED["stock"][0], "quantity": quantity}))
        self.table.put_item(Item=self.run.item("BUNDLE", bundle))
        return bundle

    def test_repeated_and_competing_claim(self):
        bundle = self.seed_bundle(10)
        self.commit(claim(self.run, bundle, "V1", NOW))
        for actor, at in (("V1", "2026-01-14T21:16+05:30"), ("V2", "2026-01-14T21:17+05:30")):
            self.rejected(claim(self.run, bundle, actor, at))
        self.assertEqual([r["volunteer_id"] for r in self.rows("CLAIM")], ["V1"])
        self.assertEqual(self.rows("STOCK")[0]["quantity"], 5)
        self.assertEqual(len(self.rows("AUDIT")), 1)

    def test_insufficient_stock_rolls_back(self):
        bundle = self.seed_bundle(4)
        self.rejected(claim(self.run, bundle, "V1", NOW))
        self.assertEqual(self.rows("BUNDLE")[0]["status"], "available")
        self.assertEqual(self.rows("STOCK")[0]["quantity"], 4)
        self.assertEqual(self.rows("CLAIM"), [])
        self.assertEqual(self.rows("AUDIT"), [])

    def test_stale_bundle_and_closed_run_cannot_claim(self):
        bundle = self.seed_bundle(10)
        self.rejected(claim(self.run, {**bundle, "quantity": 1}, "V1", NOW))
        self.table.put_item(Item={**self.run.meta, "state": "CLOSED"})
        self.rejected(claim(self.run, bundle, "V1", NOW))
        self.assertEqual(self.rows("STOCK")[0]["quantity"], 10)
        self.assertEqual(self.rows("BUNDLE")[0]["status"], "available")
        self.assertEqual(self.rows("CLAIM"), [])

    def test_same_bundle_ids_are_independent_across_runs(self):
        for run_id, actor in (("R1", "V1"), ("R2", "V2")):
            self.run = Run(run_id)
            self.table.put_item(Item={**self.run.meta, "state": "READY"})
            self.commit(claim(self.run, self.seed_bundle(10), actor, NOW))
        for run_id, actor in (("R1", "V1"), ("R2", "V2")):
            self.run = Run(run_id)
            self.assertEqual(self.rows("CLAIM")[0]["volunteer_id"], actor)
            self.assertEqual(self.rows("STOCK")[0]["quantity"], 5)

"""Local configuration invariants for the SAM stack, using the dbtest environment."""

import unittest
from pathlib import Path

import yaml


class SamLoader(yaml.SafeLoader):
    pass


def intrinsic(loader, suffix, node):
    value = loader.construct_sequence(node) if isinstance(node, yaml.SequenceNode) else loader.construct_scalar(node)
    return {suffix: value}


SamLoader.add_multi_constructor("!", intrinsic)
ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = yaml.load((ROOT / "infra/template.yaml").read_text(), Loader=SamLoader)
RESOURCES = TEMPLATE["Resources"]


class TemplateTests(unittest.TestCase):
    def test_schedule_requires_two_opt_ins(self):
        params = TEMPLATE["Parameters"]
        self.assertEqual(params["ForecastMode"]["Default"], "snapshot")
        self.assertEqual(params["EnableNightlyCheck"]["Default"], "false")
        checks = TEMPLATE["Conditions"]["ScheduleLive"]["And"]
        self.assertEqual(checks, [{"Equals": [{"Ref": "EnableNightlyCheck"}, "true"]},
                                  {"Equals": [{"Ref": "ForecastMode"}, "live"]}])
        event = RESOURCES["NightWorkflow"]["Properties"]["Events"]["Nightly"]
        self.assertEqual(event["Properties"]["State"]["If"], ["ScheduleLive", "ENABLED", "DISABLED"])

    def test_api_routes_use_iam_and_cors(self):
        api_props = RESOURCES["PehleApi"]["Properties"]
        auth = api_props["Auth"]
        self.assertTrue(auth["EnableIamAuthorizer"])
        self.assertEqual(auth["DefaultAuthorizer"], "AWS_IAM")
        self.assertIn("CorsConfiguration", api_props)
        routes, public = set(), set()
        makefile = (ROOT / "backend/Makefile").read_text()
        for name, resource in RESOURCES.items():
            if resource["Type"] != "AWS::Serverless::Function":
                continue
            self.assertIn("build-" + name, makefile)
            self.assertEqual(resource["Metadata"]["BuildMethod"], "makefile")
            props = resource["Properties"]
            self.assertIn("Role", props)
            for event in props.get("Events", {}).values():
                route = (name, event["Properties"]["Method"], event["Properties"]["Path"])
                if event["Properties"]["ApiId"] == {"Ref": "PehleApi"}:
                    routes.add(route)
                else:
                    public.add((event["Properties"]["ApiId"]["Ref"], resource.get("Condition"), *route))
        expected = {
            ("PreviewFunction", "GET", "/v1/preview"),
            ("ApiFunction", "POST", "/v1/runs"),
            ("ApiFunction", "GET", "/v1/runs/{run_id}/decisions"),
            ("ApiFunction", "GET", "/v1/runs/{run_id}/alerts/{alert_id}"),
            ("ApiFunction", "PUT", "/v1/runs/{run_id}/alerts/{alert_id}/confirmation"),
            ("ApiFunction", "GET", "/v1/runs/{run_id}/dashboard"),
            ("ApiFunction", "GET", "/v1/runs/{run_id}/dispatch"),
            ("ApiFunction", "PUT", "/v1/runs/{run_id}/dispatch"),
            ("ApiFunction", "PUT", "/v1/runs/{run_id}/bundles/{bundle_id}/claim"),
        }
        self.assertEqual(routes, expected)
        # The only route outside IAM is the optional hosted demo, off unless HostWebsite=true.
        self.assertEqual(public, {("HostedApi", "Hosted", "HostedFunction", "ANY", "/{proxy+}")})
        self.assertEqual(RESOURCES["HostedApi"]["Condition"], "Hosted")
        self.assertEqual(TEMPLATE["Parameters"]["HostWebsite"]["Default"], "false")

    def test_storage_and_monitoring(self):
        bucket = RESOURCES["PehleArtifactsBucket"]["Properties"]
        self.assertEqual(list(bucket["PublicAccessBlockConfiguration"].values()), [True] * 4)
        self.assertIn("BucketEncryption", bucket)
        table = RESOURCES["PehleStateTable"]["Properties"]
        self.assertEqual(table["BillingMode"], "PAY_PER_REQUEST")
        self.assertEqual([k["AttributeName"] for k in table["KeySchema"]], ["pk", "sk"])
        self.assertEqual(RESOURCES["FunctionLogs"]["Properties"]["RetentionInDays"], 7)
        for name in ("FunctionErrors", "WorkflowErrors", "ApiErrors"):
            self.assertEqual(RESOURCES[name]["Type"], "AWS::CloudWatch::Alarm")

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


class LiveTemplateTests(unittest.TestCase):
    """infra/live.yaml: real users' data survives teardown, and access stays narrow."""

    live = yaml.load((ROOT / "infra/live.yaml").read_text(), Loader=SamLoader)
    res = live["Resources"]

    def test_data_is_retained_and_backed_up(self):
        for name in ("PehleStateTable", "PehleArtifactsBucket"):
            self.assertEqual(self.res[name]["DeletionPolicy"], "Retain")
            self.assertEqual(self.res[name]["UpdateReplacePolicy"], "Retain")
        props = self.res["PehleStateTable"]["Properties"]
        self.assertTrue(props["PointInTimeRecoverySpecification"]["PointInTimeRecoveryEnabled"])
        self.assertTrue(props["SSESpecification"]["SSEEnabled"])
        block = self.res["PehleArtifactsBucket"]["Properties"]["PublicAccessBlockConfiguration"]
        self.assertTrue(all(block.values()))

    def test_permissions_are_scoped(self):
        statements = self.res["HostedRole"]["Properties"]["Policies"][0]["PolicyDocument"]["Statement"]
        by_action = {tuple(s["Action"]): s for s in statements}
        self.assertEqual(by_action[("s3:GetObject", "s3:PutObject", "s3:DeleteObject")]["Resource"],
                         {"Sub": "${PehleArtifactsBucket.Arn}/live-photos/*"})
        ses = by_action[("ses:SendEmail",)]
        self.assertEqual(ses["Condition"]["StringEquals"]["ses:FromAddress"], {"Ref": "MailFrom"})
        self.assertIn("parameter${SecretParameter}", by_action[("ssm:GetParameter",)]["Resource"]["Sub"])
        for statement in statements:
            self.assertNotIn("*", "".join(statement["Action"]))

    def test_schedule_and_live_switch(self):
        schedule = self.res["LiveRefreshSchedule"]["Properties"]
        self.assertEqual(schedule["ScheduleExpressionTimezone"], "Asia/Kolkata")
        self.assertEqual(schedule["ScheduleExpression"], "cron(0 0-6,15-23 * * ? *)")
        self.assertEqual(schedule["Target"]["Input"], '{"pehle_live": "refresh"}')
        env = self.res["HostedFunction"]["Properties"]["Environment"]["Variables"]
        self.assertEqual(env["PEHLE_LIVE"], "on")
        self.assertNotIn("PEHLE_LIVE_SECRET", env)  # the secret is read from SSM, never put in env

    def test_only_the_live_build_opens_on_the_real_website(self):
        flag = "VITE_HOME=live"
        self.assertIn(flag, (ROOT / "scripts/aws-live.sh").read_text())
        self.assertNotIn(flag, (ROOT / "scripts/aws-direct.sh").read_text())  # the submitted replay link

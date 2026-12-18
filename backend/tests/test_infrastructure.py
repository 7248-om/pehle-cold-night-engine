"""Offline runtime checks for the packaged SAM entry points."""

import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch

BACKEND = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(BACKEND), str(BACKEND / "src")]

from lambdas import preview, voice


class RuntimeTests(unittest.TestCase):
    def test_preview_is_only_for_the_scripted_night(self):
        response = preview.handler({"queryStringParameters": {"as_of": "2026-01-15T00:00:00+05:30"}})
        self.assertEqual(response["statusCode"], 200)
        result = json.loads(response["body"])
        self.assertTrue(result["simulated"])
        self.assertEqual([d["timing_state"] for d in result["decisions"]],
                         ["OPEN", "OPEN", "WAITING"])
        for params in ({"scenario": "live"}, {"as_of": "yesterday"}, {"zone_id": "other"}):
            self.assertEqual(preview.handler({"queryStringParameters": params})["statusCode"], 400)

    def test_voice_reuses_private_clip(self):
        polly, bucket, sdk = Mock(), Mock(), Mock()
        sdk.client.side_effect = {"polly": polly, "s3": bucket}.__getitem__
        audio = io.BytesIO(b"demo")
        polly.synthesize_speech.return_value = {"AudioStream": audio}
        with patch.dict(sys.modules, boto3=sdk), patch.dict(
            os.environ, PEHLE_S3_BUCKET="demo", POLLY_ENGINE="neural", POLLY_HINDI_VOICE_ID="Kajal"
        ):
            bucket.list_objects_v2.return_value = {}
            first = voice.handler({"key": "unexpected", "text": "unexpected"})
            key = first["audio_key"]
            self.assertRegex(key, r"^audio/demo/[0-9a-f]{64}\.mp3$")
            self.assertFalse(first["cached"])
            bucket.list_objects_v2.return_value = {"Contents": [{"Key": key, "Size": 4}]}
            self.assertTrue(voice.handler({})["cached"])
            polly.synthesize_speech.assert_called_once()
            with self.assertRaises(ValueError):
                voice.handler({"preset": "unknown"})
        args = polly.synthesize_speech.call_args.kwargs
        self.assertEqual((args["VoiceId"], args["Engine"], args["LanguageCode"]),
                         ("Kajal", "neural", "hi-IN"))
        self.assertNotIn("unexpected", args["Text"])
        self.assertTrue(audio.closed)
        bucket.put_object.assert_called_once_with(Bucket="demo", Key=key,
                                                  Body=b"demo", ContentType="audio/mpeg")

    def test_clean_lambda_package(self):
        with tempfile.TemporaryDirectory() as dest:
            subprocess.run(["make", "build-IngestForecastFunction", f"ARTIFACTS_DIR={dest}"],
                           cwd=BACKEND, capture_output=True, check=True)
            self.assertEqual({p.name for p in Path(dest).iterdir()}, {"data", "lambdas", "pehle_engine"})
            subprocess.run([sys.executable, "-c", """
from lambdas import api, ingest_forecast, evaluate_night, preview, voice, confirm_alert, claim_bundle, run_cycle
assert evaluate_night.handler(ingest_forecast.handler({}))["status"] == "ok"
assert preview.handler({})["statusCode"] == 200
assert api.handler({"httpMethod": "GET", "rawPath": "/v1/preview"})["statusCode"] == 200
assert run_cycle.handler({})["status"] == "ok"
"""], cwd=dest, env={**os.environ, "PYTHONPATH": "", "FORECAST_SOURCE_MODE": "snapshot",
                     "REPLAY_CLOCK_ISO": ""}, check=True)

    def test_hosted_template_is_optional_and_public_only_where_intended(self):
        text = (BACKEND.parent / "infra/template.yaml").read_text()
        hosted = ["HostedRole", "HostedApi", "HostedFunction", "SiteBucket", "SiteOriginAccess",
                  "SiteDistribution", "SiteBucketPolicy"]
        for name in hosted:
            self.assertIn("Condition: Hosted", text.split(f"\n  {name}:\n", 1)[1][:80], name)
        self.assertIn("Default: 'false'", text.split("HostWebsite:", 1)[1][:120])
        api = text.split("\n  HostedApi:\n", 1)[1].split("\n  HostedFunction:", 1)[0]
        self.assertNotIn("Auth", api)
        self.assertIn("ThrottlingRateLimit", api)
        self.assertIn("AttributeName: expires_at", text)
        self.assertIn("BlockPublicPolicy: true", text.split("\n  SiteBucket:\n", 1)[1][:600])


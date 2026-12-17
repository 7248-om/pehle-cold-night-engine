"""Local SDK trace buffer: paging, truncation and redaction."""

import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from aws_trace import SdkTrace, parse_since  # noqa: E402


class SdkTraceTests(unittest.TestCase):
    def test_returns_every_call_after_since_so_writes_are_not_cut_off(self):
        trace = SdkTrace()
        trace.record("DynamoDB", "TransactWriteItems", 200, {})
        for _ in range(60):
            trace.record("DynamoDB", "GetItem", 200, {})
        result = trace.since(0)
        self.assertEqual(len(result["entries"]), 61)
        self.assertEqual(result["entries"][0]["operation"], "TransactWriteItems")
        self.assertFalse(result["truncated"])
        self.assertEqual(trace.since(result["last"])["entries"], [])

    def test_flags_calls_lost_from_a_full_buffer(self):
        trace = SdkTrace(size=3)
        for _ in range(5):
            trace.record("S3", "GetObject", 200, {})
        self.assertTrue(trace.since(0)["truncated"])
        self.assertFalse(trace.since(2)["truncated"])

    def test_keeps_codes_but_never_items(self):
        trace = SdkTrace()
        trace.record("DynamoDB", "TransactWriteItems", 400, {
            "Error": {"Code": "TransactionCanceledException", "Message": "B1 taken by V1"},
            "CancellationReasons": [{"Code": "None"},
                                    {"Code": "ConditionalCheckFailed", "Item": {"volunteer_id": "V1"}}],
        })
        entry, = trace.since(0)["entries"]
        self.assertEqual((entry["error"], entry["reasons"]),
                         ("TransactionCanceledException", ["ConditionalCheckFailed"]))
        self.assertNotIn("V1", json.dumps(entry))
        self.assertNotIn("B1", json.dumps(entry))

    def test_since_validation(self):
        self.assertEqual(parse_since(""), 0)
        self.assertEqual(parse_since("since=12"), 12)
        for query in ("since=-1", "since=x", "since=1&since=2", "other=1", "since=" + "9" * 13):
            with self.assertRaises(ValueError):
                parse_since(query)


if __name__ == "__main__":
    unittest.main()

"""Durable key-value storage for live mode.

Two interchangeable stores with the same small API:
- FileStore keeps one JSON file on this machine (local development; survives restarts).
- DynamoStore uses the existing pk/sk DynamoDB table (hosted). Live keys start with "LIVE#",
  so they never collide with replay runs ("RUN#...").

Every write that edits a record passes the revision it read. A mismatch raises Conflict,
so two people editing the same farm cannot overwrite each other.
"""

import json
import os
import threading
import time
from decimal import Decimal
from pathlib import Path


class Conflict(Exception):
    """The record changed (or already exists) since it was read."""


def _plain(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    if isinstance(value, dict):
        return {k: _plain(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_plain(v) for v in value]
    return value


def _expired(item):
    return "expires_at" in item and item["expires_at"] <= time.time()


class FileStore:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.data = {}
        if self.path.exists():
            for row in json.loads(self.path.read_text(encoding="utf-8")):
                self.data[(row["pk"], row["sk"])] = row

    def _flush(self):
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(list(self.data.values()), ensure_ascii=False), encoding="utf-8")
        os.chmod(tmp, 0o600)
        os.replace(tmp, self.path)

    def get(self, pk, sk):
        with self.lock:
            item = self.data.get((pk, sk))
            return None if item is None or _expired(item) else json.loads(json.dumps(item))

    def query(self, pk, prefix=""):
        with self.lock:
            rows = [json.loads(json.dumps(v)) for (p, s), v in self.data.items()
                    if p == pk and s.startswith(prefix) and not _expired(v)]
        return sorted(rows, key=lambda r: r["sk"])

    def put(self, item, expect=None):
        """expect=None: unconditional. expect=0: must not exist. expect=n: revision must be n."""
        with self.lock:
            current = self.data.get((item["pk"], item["sk"]))
            if current is not None and _expired(current):
                current = None
            if expect == 0 and current is not None:
                raise Conflict("Already exists")
            if expect and (current is None or current.get("revision") != expect):
                raise Conflict("Changed since read")
            self.data[(item["pk"], item["sk"])] = json.loads(json.dumps(item))
            self._flush()

    def delete(self, pk, sk):
        with self.lock:
            if self.data.pop((pk, sk), None) is not None:
                self._flush()


class DynamoStore:
    def __init__(self, table):
        self.table = table

    def get(self, pk, sk):
        item = self.table.get_item(Key={"pk": pk, "sk": sk}, ConsistentRead=True).get("Item")
        return None if item is None or _expired(item) else _plain(item)

    def query(self, pk, prefix=""):
        # DynamoDB rejects an empty begins_with value, so query the whole partition when there is none.
        args = ({"KeyConditionExpression": "pk = :pk AND begins_with(sk, :p)",
                 "ExpressionAttributeValues": {":pk": pk, ":p": prefix}} if prefix else
                {"KeyConditionExpression": "pk = :pk", "ExpressionAttributeValues": {":pk": pk}})
        args["ConsistentRead"] = True
        rows = []
        while True:
            page = self.table.query(**args)
            rows += [_plain(i) for i in page["Items"] if not _expired(i)]
            if "LastEvaluatedKey" not in page:
                return rows
            args["ExclusiveStartKey"] = page["LastEvaluatedKey"]

    def put(self, item, expect=None):
        from botocore.exceptions import ClientError

        item = json.loads(json.dumps(item), parse_float=Decimal)
        args = {"Item": item}
        if expect == 0:
            args["ConditionExpression"] = "attribute_not_exists(pk)"
        elif expect:
            args["ConditionExpression"] = "revision = :r"
            args["ExpressionAttributeValues"] = {":r": expect}
        try:
            self.table.put_item(**args)
        except ClientError as error:
            if error.response["Error"]["Code"] == "ConditionalCheckFailedException":
                raise Conflict("Changed since read") from None
            raise

    def delete(self, pk, sk):
        self.table.delete_item(Key={"pk": pk, "sk": sk})

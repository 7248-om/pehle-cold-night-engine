import test from "node:test";
import assert from "node:assert/strict";
import { summarizeTrace } from "../src/traceSummary.js";

const call = (operation, extra = {}) => ({ service: "DynamoDB", operation, status: 200, error: null, reasons: [], ...extra });

test("groups calls and lists writes before reads", () => {
  const groups = summarizeTrace([call("GetItem"), call("Query"), call("GetItem"), call("TransactWriteItems")]);
  assert.deepEqual(groups.map(g => [g.operation, g.count, g.write]), [
    ["TransactWriteItems", 1, true], ["GetItem", 2, false], ["Query", 1, false],
  ]);
});

test("counts rejected calls with their error and cancellation codes", () => {
  const [write] = summarizeTrace([
    call("TransactWriteItems"),
    call("TransactWriteItems", { status: 400, error: "TransactionCanceledException", reasons: ["ConditionalCheckFailed"] }),
  ]);
  assert.equal(write.count, 2);
  assert.equal(write.failed, 1);
  assert.deepEqual(write.codes, ["TransactionCanceledException", "ConditionalCheckFailed"]);
});

test("keeps services apart and handles an empty trace", () => {
  assert.deepEqual(summarizeTrace([]), []);
  const groups = summarizeTrace([call("PutObject", { service: "S3" }), call("PutItem")]);
  assert.deepEqual(groups.map(g => g.service).sort(), ["DynamoDB", "S3"]);
});

# Pehle local replay API

Open [the offline sketch](wireframes.html) in a browser and tap the green button. Compare it with the [JSON examples](api-examples.json) in order. The [local server](../infra/README.md#local-demo) implements the seven routes. The sketch changes local state only.

Each example gives the HTTP method, path, optional JSON request body, HTTP status and JSON response body. IDs are opaque strings. All timestamps carry an offset. The server assigns write times from the replay clock. Examples advance one simulated minute between actions.

| Example | Access | Behaviour |
| --- | --- | --- |
| replay | Coordinator | Create an isolated copy of the seed. Reuse the same request ID on retry to recover the same run. Reset with a new ID. |
| decisions | Coordinator | Show three thresholds for one forecast. Compare p strictly above each threshold. A null crossing means no trigger yet. The first tick and its time are illustrative. |
| alert | Assigned farmer | Show the advisory even when audio is null. The deadline crosses midnight. |
| confirm | Assigned farmer | Record Done once. Return the original confirmation and timestamp on repeat. Stop follow-up. |
| dashboard | Coordinator | Refresh after confirmation. Count distinct confirmed farmers. PENDING can become REMINDED then FLAGGED. Done moves any open status to CONFIRMED. |
| dispatch | Volunteer or coordinator | Read the seeded blanket bundles. SCRIPTED is independent of this forecast’s volunteer decision. |
| claim, conflict | Volunteer | Only one claimant can change available to claimed. Deduct stock once. Repeat by the winner returns the original result. Offer the loser another bundle or null if none remain. A new claim requires another tap. |

Validate caller identity against the requested role, run and actor ID. Bind all IDs to the run. Keep contact details out of responses. While saving, disable the action. Show success only after the response. Retry network failures with the same request.

Use the error envelope in the invalid and conflict examples. Handle 400 INVALID_INPUT, 401 UNAUTHENTICATED, 403 FORBIDDEN, 404 NOT_FOUND, 409 ALREADY_CLAIMED and 503 FORECAST_UNAVAILABLE. Only the last is automatically retryable with backoff. On missing forecasts, show an unavailable state and suppress decisions.

## Local demo sessions

This simulator binds to 127.0.0.1:8765. Browser requests are allowed from http://localhost:5173 and http://127.0.0.1:5173. The demo profile selector is deliberately open to local users. It does not verify anyone’s real identity. Keep this server on loopback and use fictional data only.

1. GET / for the active run ID. POST /local/session with JSON `{"run_id":"R1","actor":"C1"}` for an opaque token. Choose C1 for coordinator, F07 for Sita, V1 or V2 for volunteers. Keep tokens in memory and send `Authorization: Bearer <token>`. The local server logs method and status only.
2. Send JSON bodies with Content-Type application/json (4096 bytes maximum). Use the [example paths](api-examples.json) with the chosen run ID. The response includes the original timestamp on repeated writes. Scripted alerts share the demo’s Hindi message and six-hour review deadline. Audio is pending.
3. POST /v1/runs returns 201 with a new ID. A repeated request ID returns 200 with the existing run. Select a fresh session scoped to the returned ID. GET / continues to identify the default run.
4. [Clock and reset commands](../infra/README.md#replay-clock) also require the coordinator token and X-Pehle-Local header. Advance the clock explicitly between writes to reproduce the example minutes. Closed runs reject further API actions. A conflict can also indicate changed inventory or a closed run. Refresh before trying another bundle.

The SAM template defines IAM-protected preview and replay routes. Its lightweight Lambda adapter keeps state in process memory. Cloud deployment and durable multi-instance persistence are unverified. The dispatch view combines shelter data with the [shared exposure signal](zone-priorities.md) to rank zones. The replay clock drives in-app reminders and coordinator notifications.

## Local replay clock

From `backend/`, run this offline example to see the decisions at 03:00 IST.

```sh
PYTHONPATH=src python3 -c 'from lambdas.evaluate_night import handler; print(handler({"scenario":"community.demo","as_of":"2026-01-15T03:00:00+05:30"})["decisions"])'
```

The evaluator uses the offset-aware `as_of` clock. With no clock it starts at capture time. Each capture contains predictions available then, including forecasts for later hours. No actual overnight observations enter the replay. The [January starting forecast](../backend/data/sample_forecast_snapshot.placeholder.json) and [two later revisions](../backend/data/forecast_updates.demo.json) are scripted. All three are independent of the December Open-Meteo capture.

| IST | Information available for Market, potato | First new crossing |
| --- | --- | --- |
| 14 Jan 21:00 | One of three synthetic models meets each rule. | Farmer, 1/3 > 0.20 |
| 15 Jan 00:00 | A fourth synthetic model becomes available. Two of four meet each rule. | Shelter, 0.50 > 0.35. Volunteer remains at equality. |
| 15 Jan 03:00 | Model A revises its 05:00 prediction down to 1.4°C. Three of four meet each rule. | Volunteer, 0.75 > 0.50 |
| 15 Jan 05:00 | No new forecast. The 03:00 capture is two hours old. | None. All windows have expired. |

Rewinding recomputes the result from eligible captures only. Before the first capture the result is 503. For a single snapshot the earliest known crossing is its download time. Without a capture timestamp, the score is available but timing is UNTIMED.

The first qualifying capture fixes `first_crossing`, `crossing_reason` and the original `action_window`. The target is the earliest forecast point meeting the audience rule, or the coldest point for a near miss. The demo reserves 120 minutes for farmers, 60 for shelters and 30 for volunteers before that target. If the buffer no longer fits, the target becomes the deadline. A target already reached gives no usable window. These buffers are illustrative.

Use `timing_state` for the action button. Only OPEN is actionable, from start inclusive until end exclusive. WAITING means no crossing yet. CLEARED means the current score has fallen back to or below threshold. EXPIRED means the deadline has passed, even if `should_alert` remains true. This calculation sends no notifications and stores no state.

Timed responses also include `single_rule` for an illustrative comparison: `{"first_trigger": "<ISO time or null>", "boundary_c": 1.5}`. It marks the first capture in which any model's 2 m air temperature reaches the zone boundary, as if one cold alarm went to every audience at once. Pehle never acts on it. In the January replay it fires at 21:00, while Pehle's farmer, shelter and volunteer crossings are 21:00, 00:00 and 03:00. The December capture gives `null`. Untimed results omit it.

## Bundle handoffs

Use `PUT /v1/runs/{run_id}/dispatch` with a JSON object containing the action and bundle ID. A successful write returns the updated dispatch snapshot, including the run's dispatch events. The role controls in the local demo use fictional profiles.

| Action | Actor | Other fields | Effect |
| --- | --- | --- | --- |
| donate | Coordinator | point_id, destination_zone_id, quantity | Adds 1–999 adult blankets and one available bundle with a new ID such as D1. |
| reassign | Coordinator | revision, volunteer_id, destination_zone_id | Changes the owner or route before pickup and records both sides of the change. |
| pickup | Assigned volunteer | revision | Moves a claimed bundle into transit. |
| deliver | Assigned volunteer | revision | Credits the destination shelter once and closes the bundle. |
| verify | Coordinator | revision | Records that the destination shelter reported receiving a delivered bundle. Status becomes `verified`; the audit entry names the shelter. Stock and shelter counts do not change again. |
| hold | Coordinator | — | Optional approval gate (T6.5), off by default. Once per night: new claims return 409 `AWAITING_APPROVAL` until approved. A repeat of an earlier claim still returns it. |
| approve | Coordinator | — | Reopens claims after `hold`. Once per night. Both steps are audit events on entity `plan`. |

Use the current bundle revision or zero if absent. Duplicate donations, stale revisions and out-of-order handoffs return 409. The original claim remains in history. The replay uses one shelter per zone and shows reassignment notices in the volunteer view. Switch roles within the same replay to inspect the shared state. Separate tabs do not receive push notifications. Reset creates a new run and restarting the local API clears in-memory data.

## Forecast-driven alerts

The browser starts a fresh run with `scenario=community.forecast`. Both stores skip the seeded alerts and confirmations. Each farmer uses the decision for their zone, crop and growth stage. The first open window supplies the send time and Hindi review deadline. A later clearance stops follow-up on unanswered alerts. Confirmations and prior sends stay recorded. One alert per farmer per night prevents duplicate notifications.

The default synthetic night generates eight alerts for ten farmers. The dashboard's `total` counts alerts awaiting confirmation plus confirmed alerts. `community_size` counts everyone screened. A farmer without a trigger gets no alert record. Previews do not write state.

Dispatch responses include `approval`: `null` (gate not used), `"awaiting_approval"` or `"approved"`.

The dashboard also returns `alert_events`, one row per farmer alert that has not been cleared: `alert_id`, `farmer_id`, `name`, `zone`, `status`, and the IST times `send_time`, `reminded_at`, `notified_at` (flagged for follow-up) and `confirmed_at`. A step that has not happened is `null`. Both the Moto-backed and lightweight APIs build it with the same function. These are in-app replay events, not delivered messages.

Select **Scripted practice** for the examples using `community.demo`. Switching modes starts a new run. Use a fresh request ID for each run.

## Local SDK trace

The Moto-backed server (`backend/local_demo.py`) records each AWS SDK call it makes. `GET /local/trace?since=<seq>` returns every call after that sequence number. The server keeps the latest 500 calls, and `truncated` is true when older calls after `since` were dropped. Each entry holds the service, operation, HTTP status, error code and any transaction cancellation codes. It never holds items, keys, names or contact fields. The trace lives in memory and is not part of the Lambda build or the SAM template. The lightweight Python API has no trace.

The local server handles one request at a time. When the app races two volunteers for B1, one `TransactWriteItems` commits the reservation, stock deduction, claim receipt and audit entry together. The second request then reads B1 as taken and returns 409 without writing. The [integration tests](../backend/integration/test_local_api.py) separately force two stale reads so that the conditional transaction rejects the second write.

### Replay safeguards

In forecast mode both API adapters check the destination zone’s volunteer window using the stored replay clock. A new claim outside that window returns HTTP 409 with `WINDOW_CLOSED`. Replaying the winning request for an unchanged reservation still returns the original receipt. Scripted practice permits claims throughout the night.

Dashboard `sent_total` includes alerts that subsequently cleared. The dawn report uses this historical count while the active dashboard denominator excludes cleared alerts.

The simulated offline switch queues confirmation taps in this browser tab, scoped to the current replay. Sync retains failed taps until the server acknowledges their alert. Reset starts a different run. Switching runs, closing the tab or restarting the server cannot be used to resume queued work.

## Field plan

`GET /v1/runs/{run_id}/field-plan` reads a simulated plan without changing the replay. Coordinators and F07 can request an ISO timestamp in `as_of` (defaults to run clock) and `conservative=true` or `false` (default). Only coordinators can set `crew_hours` and `pump_hours` independently to whole numbers from 0 through 24. Encode a timezone plus sign as %2B.

Example query for midnight IST is `?as_of=2026-01-15T00:00:00%2B05:30&crew_hours=7&pump_hours=6`. Before the first capture, expect `status=no_forecast`. Otherwise `status=ok` includes forecast time, hourly fields, windows, schedules, chosen and skipped options under `plan`, greedy comparison, sensitivity, assumptions and input hash. See [calculation and limitations](field-plan.md).

# Pehle local replay API

Open [the offline sketch](wireframes.html) in a browser and tap the green button. Compare it with the [JSON examples](api-examples.json) in order. The [local server](../infra/README.md#local-demo) implements these routes. The sketch changes local state only.

Each example gives the HTTP method, path, optional JSON request body, HTTP status and JSON response body. IDs are opaque strings. All timestamps carry an offset. The server assigns write times from the replay clock. Examples advance one simulated minute between actions.

| Example | Access | Behaviour |
| --- | --- | --- |
| replay | Coordinator | Create an isolated copy of the seed. Reuse the same request ID on retry to recover the same run. Reset with a new ID. |
| decisions | Coordinator | Show the crop threshold for one forecast. Compare p strictly above it. A null crossing means no trigger yet. The first tick and its time are illustrative. |
| alert | Assigned farmer | Show the advisory even when audio is null. The deadline crosses midnight. |
| confirm | Assigned farmer | Record Done once. Return the original confirmation and timestamp on repeat. Stop follow-up. |
| dashboard | Coordinator | Refresh after confirmation. Count distinct confirmed farmers. PENDING can become REMINDED then FLAGGED. Done moves any open status to CONFIRMED. |

Validate caller identity against the requested role, run and actor ID. Bind all IDs to the run. Keep contact details out of responses. While saving, disable the action. Show success only after the response. Retry network failures with the same request.

Use the error envelope in the invalid example. Handle 400 INVALID_INPUT, 401 UNAUTHENTICATED, 403 FORBIDDEN, 404 NOT_FOUND, 409 STATE_CHANGED and 503 FORECAST_UNAVAILABLE. Only the last is automatically retryable with backoff. On missing forecasts, show an unavailable state and suppress decisions.

## Local demo sessions

This simulator binds to 127.0.0.1:8765. Browser requests are allowed from http://localhost:5173 and http://127.0.0.1:5173. The demo profile selector is deliberately open to local users. It does not verify anyone’s real identity. Keep this server on loopback and use fictional data only.

1. GET / for the active run ID. POST /local/session with JSON `{"run_id":"R1","actor":"C1"}` for an opaque token. Choose C1 for coordinator, F07 for Sita. Keep tokens in memory and send `Authorization: Bearer <token>`. The local server logs method and status only.
2. Send JSON bodies with Content-Type application/json (4096 bytes maximum). Use the [example paths](api-examples.json) with the chosen run ID. The response includes the original timestamp on repeated writes. Scripted alerts share the demo’s Hindi message and six-hour review deadline. Audio is pending.
3. POST /v1/runs returns 201 with a new ID. A repeated request ID returns 200 with the existing run. Select a fresh session scoped to the returned ID. GET / continues to identify the default run.
4. [Clock and reset commands](../infra/README.md#replay-clock) also require the coordinator token and X-Pehle-Local header. Advance the clock explicitly between writes to reproduce the example minutes. Closed runs reject further API actions.

The SAM template defines an IAM-protected preview route. The optional hosted build serves the replay routes from one Lambda with DynamoDB and S3. The replay clock drives in-app reminders and coordinator notifications.

## Local replay clock

From `backend/`, run this offline example to see the decisions at 03:00 IST.

```sh
PYTHONPATH=src python3 -c 'from lambdas.evaluate_night import handler; print(handler({"scenario":"community.demo","as_of":"2026-01-15T03:00:00+05:30"})["decisions"])'
```

The evaluator uses the offset-aware `as_of` clock. With no clock it starts at capture time. Each capture contains predictions available then, including forecasts for later hours. No actual overnight observations enter the replay. The [January starting forecast](../backend/data/sample_forecast_snapshot.placeholder.json) and [two later revisions](../backend/data/forecast_updates.demo.json) are scripted. All three are independent of the December Open-Meteo capture.

| IST | Information available for Market, potato | First new crossing |
| --- | --- | --- |
| 14 Jan 21:00 | One of three synthetic models meets the rule. | Farmer, 1/3 > 0.20 |
| 15 Jan 00:00 | A fourth synthetic model becomes available. Two of four meet the rule. | None. The farmer already crossed. |
| 15 Jan 03:00 | Model A revises its 05:00 prediction down to 1.4°C. Three of four meet the rule. | None |
| 15 Jan 05:00 | No new forecast. The 03:00 capture is two hours old. | None. The window has expired. |

Rewinding recomputes the result from eligible captures only. Before the first capture the result is 503. For a single snapshot the earliest known crossing is its download time. Without a capture timestamp, the score is available but timing is UNTIMED.

The first qualifying capture fixes `first_crossing`, `crossing_reason` and the original `action_window`. The target is the earliest forecast point meeting the crop rule, or the coldest point for a near miss. The demo reserves 120 minutes before that target. If the buffer no longer fits, the target becomes the deadline. A target already reached gives no usable window. This buffer is illustrative.

Use `timing_state` for the action button. Only OPEN is actionable, from start inclusive until end exclusive. WAITING means no crossing yet. CLEARED means the current score has fallen back to or below threshold. EXPIRED means the deadline has passed, even if `should_alert` remains true. This calculation sends no notifications and stores no state.

Timed responses also include `single_rule` for an illustrative comparison: `{"first_trigger": "<ISO time or null>", "boundary_c": 1.5}`. It marks the first capture in which any model's 2 m air temperature reaches the zone boundary, as if one cold alarm ignored the crop. Pehle never acts on it. In the January replay it fires at 21:00. The December capture gives `null`. Untimed results omit it.

## Farm alert

Sita's farm has three fields, so her alert comes from those fields and not from one crop profile. Only F07 can call these routes.

| Route | Behaviour |
| --- | --- |
| `GET /v1/runs/{run_id}/farms/farm-F07/night` | The night's state, forecast time and age, checked fields and the alert. Add `as_of` for an earlier time. That view is read-only. When the local WhatsApp alert is on, `message` gives its `status`, a failure `reason` and whether it is still `pending`. |
| `PUT /v1/runs/{run_id}/farms/farm-F07/alert/opened` | Send `{}`. Records the first opening. A repeat returns the saved record. Opening stops the 22:00 reminder and the midnight flag. |

Errors are 403 for another farm, 503 `NO_FORECAST` before the first capture and 409 `WRONG_STATE` when there is no alert to open. See [the flow](../FLOW.md#3-contracts-between-stages) for the response shape.

## Forecast-driven alerts

The browser starts a fresh run with `scenario=community.forecast`. The store skips the seeded alerts and confirmations. Each farmer without listed fields uses the decision for their zone, crop and growth stage. The first open window supplies the send time and Hindi review deadline. A later clearance stops follow-up on unanswered alerts. Confirmations and prior sends stay recorded. One alert per farmer per night prevents duplicate notifications.

The default synthetic night generates eight alerts for ten farmers. The dashboard's `total` counts alerts awaiting confirmation plus confirmed alerts. `community_size` counts everyone screened. A farmer without a trigger gets no alert record. Previews do not write state.


The dashboard also returns `alert_events`, one row per farmer alert that has not been cleared: `alert_id`, `farmer_id`, `name`, `zone`, `status`, and the IST times `send_time`, `reminded_at`, `notified_at` (flagged for follow-up) and `confirmed_at`. A step that has not happened is `null`. These are in-app replay events, not delivered messages.

Select **Scripted practice** for the examples using `community.demo`. Switching modes starts a new run. Use a fresh request ID for each run.

## Local SDK trace

The Moto-backed server (`backend/local_demo.py`) records each AWS SDK call it makes. `GET /local/trace?since=<seq>` returns every call after that sequence number. The server keeps the latest 500 calls, and `truncated` is true when older calls after `since` were dropped. Each entry holds the service, operation, HTTP status, error code and any transaction cancellation codes. It never holds items, keys, names or contact fields. The trace lives in memory and is not part of the Lambda build or the SAM template.

The local server handles one request at a time. A repeated Done reads the saved receipt and writes nothing.

### Replay safeguards


Dashboard `sent_total` includes alerts that subsequently cleared. The dawn report uses this historical count while the active dashboard denominator excludes cleared alerts.

The simulated offline switch queues confirmation taps in this browser tab, scoped to the current replay. Sync retains failed taps until the server acknowledges their alert. Reset starts a different run. Switching runs, closing the tab or restarting the server cannot be used to resume queued work.

## Field plan

`GET /v1/runs/{run_id}/field-plan` reads a simulated plan without changing the replay. Coordinators and F07 can request an ISO timestamp in `as_of` (defaults to run clock) and `conservative=true` or `false` (default). Only coordinators can set `crew_hours` and `pump_hours` independently to whole numbers from 0 through 24. Encode a timezone plus sign as %2B.

Example query for midnight IST is `?as_of=2026-01-15T00:00:00%2B05:30&crew_hours=7&pump_hours=6`. Before the first capture, expect `status=no_forecast`. Otherwise `status=ok` includes forecast time, hourly fields, windows, schedules, chosen and skipped options under `plan`, greedy comparison, sensitivity, assumptions and input hash. See [calculation and limitations](field-plan.md).

## Saved farmer schedule

Use the farmer session for `/v1/runs/{run_id}/farms/farm-F07`. Open the alert before saving. Each write returns the updated night view. Use its integer revision for the next write. Refresh the night on a 409 conflict.

| Relative route | Body and result |
|---|---|
| `PUT /resources` | Send the Stage 2 body in [FLOW](../FLOW.md). The demo accepts up to 24 aggregate work hours, 0–3 optional cloth fields and 0–1000 optional litres. Use ordered IST pump intervals within 21:00–07:00. An empty array disables irrigation. |
| `POST /plan` | Send `{"revision":4,"conservative":false}` with the actual revision. This saves the plan and schedule together. Tasks contain the field, action, deadline or start in `by`, and an optional exclusive pump stop. |
| `PUT /done` | Send `{"revision":5,"field_id":"A"}` with the actual revision and scheduled field. A pump task requires its stop time to have passed or been reached. |
| `PUT /observations` | At 08:00 send the current revision and an `observations` map keyed by A, B and C. Each value is `unseen`, `clear`, `changes` or `unsure`. No image or diagnosis is stored. |
| `GET /night` | The current view includes a proposal when a newer capture is available before morning and the schedule is still open. Reading it leaves the stored schedule intact. Earlier previews omit later events. |

Editing resources replaces the active schedule until the farmer generates another one. The first recorded task locks the resource inputs. Replanning keeps completed tasks and subtracts their resource use. The separate village-phone acknowledgment does not complete a field task.

## Field comparison and pump outage (simulated)

- `GET /v1/runs/{run_id}/field-plan/compare?as_of=&crew_hours=&pump_hours=&target=&pump_down=HH:00-HH:00` — coordinator only, read-only. Returns `strategies` (recommended, budget, conservative), `resource_advice` (smallest extra crew and pump hours that protect another field), `scenarios` (no action, pump all night, greedy, recommended, conservative with action cost, diesel, hours, feasibility and net benefit) and `assumptions`. Net benefit equals the field-plan solver total; diesel is shown separately. 400 on invalid input, 403 for other roles, 405 for other methods.
- `PUT /v1/runs/{run_id}/farms/{farm_id}/outage` — the farm's farmer. Body `{revision, from, to}` (ISO, whole hours, from now until 07:00). Removes that time from the saved pump windows, keeps completed work and replans the rest. The night view then carries `outage` and a time-scoped `plan_history`.

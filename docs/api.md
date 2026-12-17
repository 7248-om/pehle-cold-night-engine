# Pehle replay API proposal

Open [the offline sketch](wireframes.html) in a browser and tap the green button. Compare it with the [JSON examples](api-examples.json) in order. These are proposed interfaces for Task 17. The sketch changes local state only.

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

The first contract covers the starting replay and key writes. Scrubbing, zone rankings and escalation timing will be specified with Tasks 16, 24 and 22.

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

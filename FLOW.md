# Pehle flow: one farm, one frost night

Status: **approved 18 December 2026. The local replay supports alert opening, resources, a saved schedule and field completion.** The tables below retain the proposed design. See [the implemented API](docs/api.md#saved-farmer-schedule) for differences. My field combines stages 2–4, POST /plan saves the schedule atomically, and 08:00 allows completion review. Photo assessment remains proposed.
Items marked **[Q1]** to **[Q5]** refer to the decisions at the end.

## 1. State machine

One record per farm per night. The night is the IST evening date, also after midnight (`2026-01-14`).

```mermaid
stateDiagram-v2
    [*] --> forecast_ready: stored forecast captured
    forecast_ready --> no_alert: 21:00 check, no field at risk
    forecast_ready --> alert_sent: 21:00 check, a field crosses its threshold
    alert_sent --> alert_opened: farmer opens the alert
    alert_opened --> resources_entered: farmer says what he has tonight
    resources_entered --> plan_generated: optimiser
    plan_generated --> schedule_generated: scheduler
    schedule_generated --> resources_entered: farmer edits resources
    schedule_generated --> action_done: farmer taps Done
    action_done --> photos_uploaded: next morning
    photos_uploaded --> damage_estimated: range returned
    damage_estimated --> [*]: farmer confirms or overrides
    no_alert --> [*]
```

| State | Entered by | Precondition | Writes |
| --- | --- | --- | --- |
| `forecast_ready` | Clock | A capture exists with `fetched_at <= now` | NIGHT |
| `no_alert` | 21:00 check | No field at risk | NIGHT |
| `alert_sent` | 21:00 check, or a later capture | A field at risk, no alert tonight | ONCE, ALERT, NIGHT |
| `alert_opened` | Farmer | Alert belongs to this farmer | `opened_at` |
| `resources_entered` | Farmer | Alert opened | RESOURCES, new revision |
| `plan_generated` | Server | Resources saved | PLAN |
| `schedule_generated` | Server | Plan saved | SCHEDULE |
| `action_done` | Farmer | Schedule exists | CONFIRM |
| `photos_uploaded` | Farmer | Clock at 06:00 or later | PHOTO |
| `damage_estimated` | Server, then farmer | One photo, or a reference card chosen | DAMAGE |

Rules:

- **Transitions are conditional writes.** Each one checks the expected state and revision. Repeating a request returns the saved result.
- **One alert per farm per night.** The existing `ONCE` item enforces this, whatever the retry pattern.
- **A newer forecast never silently changes a plan.** The plan keeps the capture it used. A newer capture marks it `outdated` and the screen offers "Plan again".
- **Plan and schedule run in one request.** They remain separate states so a failure between them can resume.
- **Done means "I did it".** It moves from the alert to after the schedule. Opening an alert is recorded separately.
- **A farmer can skip action.** Photos are allowed from `alert_sent` onward after 06:00, so a missed alert does not block the morning check.

## 2. Screens and routes

The app keeps its single page and `?tab=` links. The farmer sees one path, and the app opens the step matching the farm's state.

| Step | Route | Shows | Main button |
| --- | --- | --- | --- |
| 1 Alert | `?tab=alert` | Hindi message, fields at risk, forecast age, listen | देखें / See what to do |
| 2 Tonight's resources | `?tab=resources` | People, hours, pump time, optional cloth and diesel | योजना बनाएँ / Make plan |
| 3 Plan | `?tab=plan` | One action per field, skipped fields with reasons, exact versus greedy, one more hour | समय देखें / See times |
| 4 Schedule | `?tab=schedule` | Start and stop per field, conservative toggle, comparison with all night | हो गया / Done |
| 5 Morning check | `?tab=morning` | Photo upload, damage range, confirm or override, four reference cards | पक्का करें / Confirm |

- Old links redirect: `farmer` to `alert`, `fields` to `plan`, `overview` to the current step, `report` to `morning`.
- The header keeps the demo label, the replay clock and the language toggle. Hindi is the default.
- "More" keeps the forecast detail screen and the AWS trace. The village list depends on **[Q4]**.

Every screen shows three labels when relevant: "Simulated data", the capture date and age, and "Demo placeholder" beside unsourced numbers.

## 3. Contracts between stages

All routes sit under `/v1/runs/{run_id}/farms/{farm_id}`, and the caller's session must own the farm.
Server time is the replay clock. Clients never send `now`.
Durations are integer minutes, money is integer rupees and scores are integers per 1000. Temperatures are stored as `Decimal`.

### Stage 1: `GET /night`

```json
{
  "farm_id": "farm-F07", "night": "2026-01-14", "state": "alert_sent", "revision": 2,
  "now": "2026-01-14T21:15:00+05:30", "read_only": false, "simulated": true,
  "forecast": {"fetched_at": "2026-01-14T21:00:00+05:30", "age_minutes": 15, "stale": false,
               "source": "demo-placeholder-snapshot"},
  "alert": {"alert_id": "A07", "sent_at": "2026-01-14T21:00:00+05:30",
            "action_by": "2026-01-15T01:00:00+05:30", "text_hi": "…", "text_en": "…",
            "audio_url": null, "opened_at": null,
            "fields_at_risk": [{"field_id": "A", "crop": "potato", "score_pm": 1000,
                                "threshold_c": 0.0, "threshold_is_placeholder": false}]}
}
```

`PUT /alert/opened` takes `{}` and returns the same shape with `state: alert_opened`.

### Stage 2: `PUT /resources`

```json
{"revision": 3, "people": 3, "hours_each": 2,
 "pump": [{"from": "2026-01-14T22:00:00+05:30", "to": "2026-01-15T04:00:00+05:30"}],
 "cloth_fields": null, "diesel_l": null}
```

Returns `crew_minutes: 360`, `pump_minutes: 360`, the new `revision` and `state: resources_entered`.
`null` means "not given", so that limit is not applied. It never means zero.

### Stage 3: `POST /plan`

Request: `{"revision": 4}`

```json
{
  "state": "plan_generated", "plan_id": "P4", "outdated": false,
  "forecast_fetched_at": "2026-01-14T21:00:00+05:30",
  "chosen": [{"field_id": "A", "action": "cover", "crew_minutes": 240, "pump_minutes": 0,
              "cost_inr": 1500, "expected_benefit_inr": 27300}],
  "skipped": [{"field_id": "B", "reason": "no_resources", "remaining_crew_minutes": 120,
               "remaining_pump_minutes": 180}],
  "total_expected_benefit_inr": 27300,
  "greedy": {"chosen": [{"field_id": "A", "action": "irrigate"}], "total_expected_benefit_inr": 17600},
  "one_more_hour": {"crew_gain_inr": 10650, "pump_gain_inr": 950},
  "wording": "expected benefit under these assumptions",
  "placeholders": ["costs", "effectiveness", "field values"]
}
```

Skip reasons: `no_frost`, `too_late`, `negative_benefit`, `no_resources`, `no_allowed_action`.
The figures above are the acceptance test case. They are not the live replay output.

### Stage 4: `POST /schedule`

Request: `{"plan_id": "P4", "conservative": false}`

```json
{
  "state": "schedule_generated", "conservative": false,
  "fields": [{"field_id": "A", "action": "irrigate",
              "frost_windows": [{"from": "2026-01-15T01:00:00+05:30", "to": "2026-01-15T04:00:00+05:30"}],
              "runs": [{"start": "2026-01-15T00:00:00+05:30", "stop": "2026-01-15T05:00:00+05:30"}],
              "run_minutes": 300, "all_night_minutes": 600,
              "fits_pump_window": true}]
}
```

`to` and `stop` are exclusive everywhere. A field with `cover` gets `cover_by` and no pump run.

`PUT /done` takes `{"revision": 6}` and returns `state: action_done` with `done_at`.

### Stage 5: photos and damage

1. `POST /photos` with `{"field_id": "A", "content_type": "image/jpeg", "bytes": 812345}` returns `photo_id`, `upload_url` and `expires_in`.
2. The browser uploads the file straight to S3. Locally, the demo server provides an equivalent upload URL.
3. `POST /damage` with `{"field_id": "A", "photo_ids": ["PH1"]}` returns a range:

```json
{"state": "damage_estimated", "field_id": "A", "method": "reference_cards",
 "low_pct": null, "high_pct": null, "cards": ["none", "light", "moderate", "severe"],
 "farmer_choice": null, "advisory": true}
```

4. `PUT /damage/A` with `{"choice": "confirm"}` or `{"choice": "override", "card": "light"}` stores the farmer's answer beside the estimate. It never replaces the estimate.

With a model, `method` is `model` and both percentages are set. The server rejects a range where `low_pct` equals `high_pct`.

### Errors

The existing shape stays: `{"error": {"code", "message", "retryable"}}`. New codes are `WRONG_STATE` (409, includes the current state), `STALE_REVISION` (409), `NO_FORECAST` (503) and `TOO_EARLY` (409, photos before 06:00).

## 4. Data model

One DynamoDB table, `pk = RUN#<run_id>`. No index and no scans.

| Sort key | Contents | Status |
| --- | --- | --- |
| `META` | Clock, scenario, revision | Exists |
| `FARMER#F07` | Name, language, zone | Exists |
| `FARM#farm-F07`, `FIELD#farm-F07#A` | Farm and fields | New. Fields live only in `fields.demo.json` today |
| `FORECAST#zone#time` | S3 key, checksum | Exists |
| `NIGHT#farm#2026-01-14` | State, revision, state times | New |
| `ONCE#…`, `ALERT#A07`, `CONFIRM#A07` | Deduplication, alert, Done | Exist. Alert scope moves from crop profile to farm |
| `RESOURCES#farm#night#rev` | Farmer's answers | New |
| `PLAN#farm#night#rev`, `SCHEDULE#farm#night#rev` | Saved outputs with input hash and capture time | New. An unused `PLAN` key exists |
| `PHOTO#farm#night#id`, `DAMAGE#farm#night#field` | Object key, range, farmer's answer | New |
| `AUDIT#time#event` | One row per transition | Exists |

S3 holds `runs/<run>/forecasts/…`, `runs/<run>/photos/…` and `audio/…`. The hosted role can only reach the forecast prefix today, so stage 5 must extend it.

## 5. How the replay clock drives each stage

| Clock | What happens |
| --- | --- |
| 20:59 | No forecast yet |
| 21:00 | First capture. The scheduled check scores every field and creates the alert |
| 21:15 | Default start. The farmer opens the alert, enters resources, and gets the plan and schedule |
| 22:00 | One reminder if the alert is unopened |
| 00:00 | Second capture. A saved plan is marked `outdated` if its inputs changed |
| 03:00 | Third capture. Start times already passed are shown as passed |
| 05:00 | Last forecast hour |
| 08:00 | **New tick.** Photos and damage check |

- **The clock only moves forward.** Going back is a read-only preview.
- **Previews show history instead of an empty screen.** Every record has a timestamp, so a preview at T shows the records written by T. This fixes the misleading "Available after 9:00 PM" message.
- **The 21:00 check is one function.** The replay clock calls it locally and in the hosted demo. An EventBridge schedule can call the same function, and stays disabled by default.
- **The clock must reach the morning.** `advance()` rejects any time after 05:00 today.
- **Frost after 05:00 is unknown.** The stored forecast ends at 05:00 while the all-night comparison runs to 07:00. The screen must say so instead of implying safety.

## 6. Pure modules

| Module | Input to output | Today |
| --- | --- | --- |
| `frost_window.py` | Hourly temperatures to windows and runs | Exists, reused |
| `triage.py` | Options and limits to plan, greedy, one more hour | Exists. Extend to minutes and optional limits |
| `field_plan.py` | Wires both together on a read-only GET | Exists. Split into plan and schedule |
| `night_flow.py` | State transitions | New |
| `damage.py` | Cards or model output to a validated range | New |

## 7. Decisions

- **[Q1]** An irrigated field's pump hours come from the scheduler. The acceptance figures stay as pure solver tests.
- **[Q2]** The live demo uses the replay data with 6 pump hours by default.
- **[Q3]** Stage 5 starts with reference cards. A vision model follows only if time allows.
- **[Q4]** The village coordinator list stays under "More", without blankets.
- **[Q5]** The hosted Sydney demo stays untouched until the new flow works locally.

## 8. Stage 1 as built

- `GET /night` accepts an optional `as_of` no later than the replay clock, for previews. It also returns every checked field in `fields`.
- Alerts carry `reminded_at` and `risk_passed`. The second is true when a newer forecast no longer puts any field at risk. The alert is never deleted.
- Each field at risk also has `models_met` and `model_count`.
- A field is at risk when its model agreement exceeds its crop's cost/loss cutoff. This is the existing rule, now applied per field.
- The review deadline is 2 hours before the first likely frost hour. That is a demo placeholder, shown as such.
- Village message acknowledgment stays under More. Field completion is recorded on the saved schedule. `?tab=farmer` still opens that screen.
- "See what to do" opens the resource form or the saved farm schedule.

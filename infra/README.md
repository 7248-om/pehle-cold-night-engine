# Pehle infrastructure

[template.yaml](template.yaml) defines one demo stack for Mumbai. Leave the defaults unchanged during replay. No AWS credentials are needed to run the offline tests.

```mermaid
flowchart LR
    Caller[Signed GET /v1/preview] --> API[HTTP API]
    API --> Preview[Preview Lambda]
    Preview --> Demo[Packaged synthetic replay]
    Timer[21:00 IST schedule · disabled] --> Flow[Standard Step Functions]
    Flow --> Ingest[Forecast Lambda]
    Ingest --> Check{Usable forecast?}
    Check -->|Yes| Score[Evaluate Lambda]
    Check -->|No| Failed[Failed execution]
    Voice[Private voice test] --> Polly[Kajal · neural · hi-IN]
    Voice --> S3[Private S3 test clip]
    Confirm[Private confirmation stub] -. planned .-> Table[(Run records)]
    Claim[Private claim stub] -. planned .-> Table
```

## Local validation

From the repo root with Python, make and the AWS SAM CLI available, run these checks before deploying.

```sh
python3 -m unittest discover -s backend/tests
sam validate --lint --region ap-south-1 --template-file infra/template.yaml
sam build --template-file infra/template.yaml
```

The [Makefile](../backend/Makefile) copies runtime modules and data into the Lambda package root. It excludes local environments, secrets, tests and development dependencies. The handlers use the runtime Python standard library and the Lambda-provided boto3 SDK. Revisit packaging if a new runtime dependency is added.

## Entry points and defaults

| Component | Behaviour |
| --- | --- |
| PreviewUrl | [IAM authorization](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-property-httpapi-httpapiauth.html) on GET /v1/preview. Accepts only an optional URL-encoded `as_of` timestamp. For example, `?as_of=2026-01-14T18%3A30%3A00Z` selects midnight IST. Synthetic data only. |
| ApiFunction | Seven IAM-protected demo routes under /v1/runs. Role headers select fictional actors. Lambda memory is per instance and can be discarded. Use Moto locally for transaction tests. |
| NightWorkflowArn | Manual input `{"zone_id":"agra-khandauli-01"}`. Calls ingestion and passes its complete result into evaluation. A missing forecast fails the execution. Inspect the output for age and fallback warnings. |
| ForecastMode | Defaults to `snapshot` using the packaged December fixture. `live` opts into Open-Meteo. This setting is independent of the January preview. |
| EnableNightlyCheck | The [Scheduler event](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-property-statemachine-statemachineschedulev2.html) runs at 21:00 Asia/Kolkata only when this parameter is `true` **and** ForecastMode is `live`. Keep disabled for the demo. |
| VoiceFunction | Private manual test only. Calls Polly in the stack region and caches approved Hindi scripts as private MP3s. It can consume credits. No scheduled or HTTP trigger. |
| ConfirmAlertFunction and ClaimBundleFunction | Private in-memory handlers with no triggers. The [transaction design](dynamodb_schema.md) is ready for Tasks 21 and 26. |

## Permissions and operations

- Preview and evaluation have log access only. Ingestion has forecast object read/write access under `runs/*/forecasts/*` for later persistence. The current handler still uses packaged data and the process cache.
- The shared record role limits [transaction operations](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html) to the stack table and RUN partitions. Role and ownership checks for each request belong in Task 17. Voice can synthesize speech in-region and list and write MP3s under `audio/demo/`. S3 blocks public access and denies insecure transport.
- The generated workflow role invokes only ingestion and evaluation. Scheduler starts the workflow. The existing [escalation outline](escalation_workflow.asl.json) contains placeholder steps and stays outside the stack until Task 22.
- Function logs share a seven-day log group. CloudWatch alarms track Lambda errors, workflow failures and HTTP 5xx responses in five-minute windows. Inspect alarms in CloudWatch. No external recipient, alarm action or billing alert is configured.
- Cloud deployment requires account verification, a cost review and deployment permissions. Generated bucket and table names are exposed through outputs. Before teardown, remove only this stack’s demo objects from its bucket. Deleting the stack removes its demo table.

## Local demo

Task 15 uses Moto in memory for S3 and DynamoDB. The service runs on the loopback interface without cloud credentials. It exposes demo status, replay clock and reset. The SAM build is validated separately. No API Gateway, Lambda runtime, Polly, scheduling or Step Functions deployment is involved.

From the repository root, install the optional dependencies once, then start the process.

```sh
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install './backend[dbtest]'
backend/.venv/bin/python backend/local_demo.py
```

Open [local status](http://127.0.0.1:8765/) to see the active run ID and counts. Expect 10 farmers, 10 alerts, 6 confirmations, 3 blanket bundles, 0 claims and 3 synthetic forecasts. At 21:15 IST the first forecast is available. Midnight and 03:00 revisions remain outside the clock cutoff. Each forecast has a run-specific object key and SHA-256 checksum.

In another terminal, select a fictional coordinator. Repeat this step with the current run ID after resetting the demo.

```sh
base=http://127.0.0.1:8765
run=R1
auth=$(curl -fsS -H 'Content-Type: application/json' -d "{\"run_id\":\"$run\",\"actor\":\"C1\"}" "$base/local/session" | python3 -c 'import json,sys; print(json.load(sys.stdin)["token"])')
curl -fsS -H "Authorization: Bearer $auth" "$base/v1/runs/$run/dashboard"
```

To reset only the selected run, use

```sh
curl -fsS -X POST -H "Authorization: Bearer $auth" -H 'X-Pehle-Local: 1' "$base/runs/$run/reset"
```

The selected run becomes CLOSED and links to a fresh READY run. Retrying the same reset returns the original replacement. Inspect an old run at `/runs/R1`. Other runs are independent. Ctrl+C stops the server and discards all in-memory data. Restarting seeds R1 again.

### Replay clock

The local simulator shares the schedule's ingestion and evaluation handlers. It explicitly selects checksummed synthetic captures from Moto S3, even if the environment specifies live weather. It never activates EventBridge. The deployed schedule path still needs its cloud storage integration.

Use the current run ID shown at [local status](http://127.0.0.1:8765/). For a fresh server the ID is R1. This command selects midnight in India for Sita.

```sh
curl -fsS -X POST -H "Authorization: Bearer $auth" -H 'X-Pehle-Local: 1' "$base/runs/$run/clock?as_of=2026-01-14T18:30:00Z&farmer_id=F07"
```

The clock accepts offset-aware timestamps from 21:00 IST on 14 January through 05:00 IST on 15 January 2026. Encode a literal plus sign as %2B. The farmer defaults to F07. The response includes the selected time, current committed cursor, read-only flag, forecast age and three audience decisions.

- Seeding evaluates the first forecast for eight distinct zone, crop and stage combinations. The initial cursor is 21:15 IST.
- Advancing across captures commits new DECISION versions and the clock revision together. Midnight brings the count to 16, and 03:00 brings it to 24. Skipping a step still processes all eligible captures. Between updates the clock can expire windows without creating new versions.
- Retrying the same step reuses stored scores. Earlier timestamps are read-only previews. They leave the cursor and alert records unchanged. In the default Forecast-driven mode the same clock commit creates at most one alert per farmer from these decisions. Scripted practice keeps ten seeded alerts separate from the decision records.
- State lasts until the server stops. Reset creates a new independent replay.

## Alert escalation

Scripted practice starts with one seeded alert per farmer at 21:00 IST. Forecast-driven runs send each generated alert at its first crossing and follow the same schedule. A later cleared forecast stops follow-up on unanswered alerts. Advance to 22:00 for a single in-app reminder, then midnight for a coordinator notice. Jumping directly to midnight records both scheduled times. Rewinding only previews earlier forecasts. Done clears outstanding follow-up, including after a flag.

The manual Standard workflow accepts `{"run_id":"R1","alert_id":"A07"}` for an existing pending farmer alert in the stack table. It records delivery, waits one hour, records a reminder and waits two more hours before flagging. Conditional writes stop further delivery if confirmation commits first. If a reminder commits first, Done still blocks the flag. The waits finish before the next conditional write checks for confirmation.

The local clock simulates these transitions without running AWS. The cloud workflow has no automatic trigger. It requires seeded DynamoDB records and a confirmation writer using the same table. The in-memory Lambda API does not share that storage. No SMS, calls or external notifications are sent.

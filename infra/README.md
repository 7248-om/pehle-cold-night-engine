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
| NightWorkflowArn | Manual input `{"zone_id":"agra-khandauli-01"}`. Calls ingestion and passes its complete result into evaluation. A missing forecast fails the execution. Inspect the output for age and fallback warnings. |
| ForecastMode | Defaults to `snapshot` using the packaged December fixture. `live` opts into Open-Meteo. This setting is independent of the January preview. |
| EnableNightlyCheck | The [Scheduler event](https://docs.aws.amazon.com/serverless-application-model/latest/developerguide/sam-property-statemachine-statemachineschedulev2.html) runs at 21:00 Asia/Kolkata only when this parameter is `true` **and** ForecastMode is `live`. Keep disabled for the demo. |
| VoiceFunction | Private manual test only. Calls Polly in the stack region and overwrites a fixed private MP3. It can consume credits. No scheduled or HTTP trigger. |
| ConfirmAlertFunction and ClaimBundleFunction | Private placeholders with no triggers. The [transaction design](dynamodb_schema.md) is ready for Tasks 21 and 26. |

## Permissions and operations

- Preview and evaluation have log access only. Ingestion has forecast object read/write access under `runs/*/forecasts/*` for later persistence. The current handler still uses packaged data and the process cache.
- The shared record role limits [transaction operations](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/transaction-apis-iam.html) to the stack table and RUN partitions. Role and ownership checks for each request belong in Task 17. Voice can synthesize speech in-region and write one object. S3 blocks public access and denies insecure transport.
- The generated workflow role invokes only ingestion and evaluation. Scheduler starts the workflow. The existing [escalation outline](escalation_workflow.asl.json) contains placeholder steps and stays outside the stack until Task 22.
- Function logs share a seven-day log group. CloudWatch alarms track Lambda errors, workflow failures and HTTP 5xx responses in five-minute windows. Inspect alarms in CloudWatch. No external recipient, alarm action or billing alert is configured.
- Cloud deployment requires account verification, a cost review and deployment permissions. Generated bucket and table names are exposed through outputs. Before teardown, remove only this stack’s demo objects from its bucket. Deleting the stack removes its demo table.

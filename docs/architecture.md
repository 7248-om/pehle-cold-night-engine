# Pehle System Architecture

See the [current SAM stack](../infra/README.md) for what is wired today.

## 0. What runs today

The in-app **How it runs** panel shows this table from [architecture.js](../frontend/src/architecture.js). A test checks each AWS resource name against [template.yaml](../infra/template.yaml). Nothing is deployed to AWS.

| Step | In this demo | On AWS (SAM template) | Status |
| --- | --- | --- | --- |
| 1. Night check starts | Replay clock you move by hand | 21:00 IST schedule → NightWorkflow (Step Functions); schedule disabled by default | Defined in SAM · not deployed |
| 2. Forecast snapshot saved and read | Boto3 S3 calls to Moto | PehleArtifactsBucket (S3) | Emulated locally · Moto |
| 3. Decide who acts and when | Pehle Python engine on this computer | EvaluateNightFunction (Lambda) with the same engine code | Runs locally |
| 4. Alerts, Done taps and the dashboard | Boto3 DynamoDB transactions to Moto | PehleStateTable (DynamoDB) behind PehleApi and ApiFunction | Emulated locally · Moto |
| 5. Reminders and flags | Escalation rules applied on each clock move | AlertEscalation (Step Functions) | Defined in SAM · not deployed |
| 6. Hindi voice | The device's own Hindi voice, if it has one | VoiceFunction → Amazon Polly; never run against AWS | Defined in SAM · not deployed |
| 7. Volunteer reserves a bundle | Conditional DynamoDB transaction to Moto | ClaimBundleFunction stub; PehleStateTable writes planned | Emulated locally · Moto |
| 8. Messages to real people | In-app only; nothing is sent | No SMS or notification service in the template | Not built |

The sections below describe the intended end-to-end system.

## 1. AWS Components

| Layer | AWS Service | Role |
| --- | --- | --- |
| Scheduling | **EventBridge** (Scheduler or rules) | Runs the forecast check on a schedule (e.g., 9 PM). In the demo, a replay clock sends simulated time to the same code path. |
| Compute | **Lambda** | Fetches forecasts, scores radiative frost risk, computes uncertainty band, applies cost-loss thresholds, builds alerts and dispatch plans. |
| Data | **DynamoDB** | Stores crops, farmers, zones, shelters, stock, claims, alerts, confirmations, and audit logs. |
| Storage | **S3** | Stores forecast snapshots (so the demo never depends on a live API) and Amazon Polly audio files. |
| Voice | **Amazon Polly** | Generates Hindi voice messages (verify available Hindi voices in region and test number/time pronunciation). |
| Workflow | **Step Functions** | Escalation loop: send alert -> wait N min -> re-nudge -> wait M min -> flag on dashboard & notify coordinator. |
| Notifications | **SNS** | Production delivery channel (simulated in demo; India SMS requires sender registration). |
| API | **API Gateway** | REST/HTTP endpoints for frontend (optional if Amplify functions are used). |
| Frontend | **AWS Amplify** | Hosts farmer phone mock, community dashboard, cost-loss screen, and dispatch map. |
| Optional | **Strands Agents (Bedrock)** | Rephrases alert templates into natural plain Hindi (not required for core decision logic). |

## 2. End-to-End Data Flow

```text
EventBridge (or replay clock)
  -> Lambda: fetch forecast (live Open-Meteo API or S3 snapshot)
  -> Lambda: risk score + uncertainty band + cost-loss decision
  -> DynamoDB: write alerts (with idempotency key), zone scores, dispatch plan
  -> Polly -> S3: synthesize Hindi voice alert
  -> Step Functions: nudge / wait / re-nudge / flag
  -> Amplify frontend: phone mock, community dashboard, cost-loss view, dispatch map
  -> Farmer taps "Done" / Volunteer claims bundle -> DynamoDB update -> dashboard refresh
```

## 3. Live vs. Simulated (Demo Honesty Matrix)

| Element | In Demo | In Production |
| --- | --- | --- |
| Forecast data | Stored snapshot of one cold night in S3 (and live API if verified) | Live forecast API |
| 9 PM trigger | Replay clock feeds simulated time to the same Lambda | EventBridge schedule |
| Delivery | Phone-style screen + Polly audio | SMS or voice via SNS / telephony (with India sender registration) |
| Confirmation | "Done" button in phone mock | IVR ("press 1"), WhatsApp, or SMS reply |
| Farmers | Researched persona & simulated community | Real farmer groups |
| Alert history | Simulated & explicitly labelled | Learned from real outcomes |

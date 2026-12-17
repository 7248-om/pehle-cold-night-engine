# Pehle System Architecture

See the [current SAM stack](../infra/README.md) for what is wired today. The sections below describe the intended end-to-end system.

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

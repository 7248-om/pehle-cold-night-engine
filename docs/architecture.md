# Pehle System Architecture

Pehle has **three distinct layers** that must not be conflated: the **hosted replay** (Sydney demo stack), **local live mode** (`/?app=live` on one machine), and **optional / not-deployed services**.

```mermaid
flowchart TB
    subgraph Hosted["1. Hosted replay · Sydney demo (infra/direct.yaml)"]
        HBrowser["Browser (/)"] -->|HTTPS| HAPI["API Gateway"]
        HAPI --> HLambda["Lambda (replay + field solver)"]
        HLambda --> HSite["React build + pre-generated Hindi MP3s"]
        HLambda --> HS3["Private S3 bucket (snapshots)"]
        HLambda --> HDB["DynamoDB (sessions, nights, revisions)"]
        HLambda --> HLogs["CloudWatch Logs"]
        HPolly["Amazon Polly Kajal (build-time)"] -.-> HSite
    end

    subgraph Live["2. Local live mode · single machine (/?app=live)"]
        LBrowser["Browser (/?app=live)"] --> LAPI["Local Python HTTP /v2/*"]
        LAPI --> LEngine["Shared Pehle frost engine"]
        LAPI --> LStore["backend/.live/store.json + stripped JPEGs"]
        LAPI --> LOM["Open-Meteo forecast fetch"]
        LAPI --> LMail["Console sign-in codes and email log"]
    end

    subgraph Optional["3. Optional / not deployed on Sydney demo"]
        OFull["infra/template.yaml (EventBridge, Step Functions)"]
        OSES["Amazon SES (live email)"]
        OLivePolly["Runtime VoiceFunction (Amazon Polly)"]
        OWA["Meta WhatsApp Cloud API (off by default)"]
        OBedrock["Optional explanation rewriter (not enabled)"]
    end
```

## 1. Hosted replay vs. local live mode vs. optional services

| Capability | Hosted replay (Sydney demo) | Local live mode (`/?app=live`) | Optional / not deployed |
|---|---|---|---|
| Data source | Synthetic cold-night snapshot + saved December Open-Meteo sample | Live Open-Meteo forecast refresh | Automated EventBridge schedule (`infra/template.yaml`) |
| Accounts & state | Fictional demo profiles (`F07`–`F09`, `C1`), DynamoDB + S3 (Moto locally) | Email code auth, villages/farms, `backend/.live/store.json` | CloudFront, Step Functions escalation, hosted live stack |
| Audio | Pre-generated Hindi MP3s bundled at build time (or browser voice fallback) | Text / browser voice | Runtime `VoiceFunction` → Amazon Polly |
| Messaging | User-reviewed WhatsApp / email drafts only; never auto-sent | Console-printed sign-in codes and email logs | Amazon SES; optional WhatsApp Cloud API (off by default) |
| Explanations | Deterministic solver-derived EN/HI explanations + validator | Deterministic solver outputs | Optional Bedrock rewrite (disabled; requires access & zero-cost check) |
| Expiry / limits | Sydney demo expires **21 December 2026 at 00:00 IST** (teardown separate) | Runs only on the local machine | Requires separate AWS rollout and agronomic validation |

## 2. Recording vs. current build

[content/Pehle-farm.mp4](../content/Pehle-farm.mp4) (102 seconds) captures the Sydney demo flow before several later additions on `main`. Use this table when presenting:

| Feature | In `Pehle-farm.mp4` | In current `main` build |
|---|---|---|
| Opening alert, resource save, plan, midnight replan, morning review, AWS trace | Shown | Available |
| Split pump window preservation on crew edits (Phase 1.2) | Not shown | Available |
| “Estimated benefit before diesel” labels across EN/HI/print (Phase 1.3) | Earlier wording | Available |
| Interactive crew + pump preview, EN/HI skip explanations, multi-night, persistent offline, farm observations (Phase 2) | Not shown | Available |
| 9-beat guided walkthrough (Skip + Restart), reconciled impact dashboard, change badges, 360 px polish (Phase 3) | Not shown | Available |

## Local replay and optional full template

The table describes the offline path and the separate [full template](../infra/template.yaml). The direct stack omits CloudFront, Step Functions and scheduled jobs.

| Step | Offline replay | Full template | Local status |
|---|---|---|---|
| 1. Night check starts | Replay clock you move by hand | 21:00 IST schedule → NightWorkflow (Step Functions); schedule disabled by default | Defined in SAM · not deployed |
| 2. Forecast snapshot saved and read | Boto3 S3 calls to Moto | PehleArtifactsBucket (S3) | Emulated locally · Moto |
| 3. Decide if and when to alert | Pehle Python engine on this computer | EvaluateNightFunction (Lambda) with the same engine code | Runs locally |
| 4. Alerts, Done taps and the dashboard | Boto3 DynamoDB transactions to Moto | PehleStateTable (DynamoDB) behind HostedApi and HostedFunction | Emulated locally · Moto |
| 5. Reminders and flags | Escalation rules applied on each clock move | AlertEscalation (Step Functions) | Defined in SAM · not deployed |
| 6. Hindi voice | The device's own Hindi voice, if it has one | VoiceFunction → Amazon Polly; never run against AWS | Defined in SAM · not deployed |
| 7. Messages to real people | Optional WhatsApp alert to one phone you own, through Meta's WhatsApp Cloud API ([setup](whatsapp.md)) | No SMS or notification service in the template | Optional, off by default |

The sections below describe the intended end-to-end system.

## 1. AWS Components

| Layer | AWS Service | Role |
| --- | --- | --- |
| Scheduling | **EventBridge** (Scheduler or rules) | Runs the forecast check on a schedule (e.g., 9 PM). In the demo, a replay clock sends simulated time to the same code path. |
| Compute | **Lambda** | Fetches forecasts, scores radiative frost risk, computes uncertainty band, applies cost-loss thresholds, builds alerts. |
| Data | **DynamoDB** | Stores crops, farmers, zones, alerts, confirmations, and audit logs. |
| Storage | **S3** | Stores forecast snapshots (so the demo never depends on a live API) and Amazon Polly audio files. |
| Voice | **Amazon Polly** | Generates Hindi voice messages (verify available Hindi voices in region and test number/time pronunciation). |
| Workflow | **Step Functions** | Escalation loop: send alert -> wait N min -> re-nudge -> wait M min -> flag on dashboard & notify coordinator. |
| Notifications | **SNS** | Production delivery channel (simulated in demo; India SMS requires sender registration). |
| API | **API Gateway** | REST/HTTP endpoints for frontend (optional if Amplify functions are used). |
| Frontend | **AWS Amplify** | Hosts farmer phone mock, community dashboard, and cost-loss screen. |
| Optional | **Strands Agents (Bedrock)** | Rephrases alert templates into natural plain Hindi (not required for core decision logic). |

## 2. End-to-End Data Flow

```text
EventBridge (or replay clock)
  -> Lambda: fetch forecast (live Open-Meteo API or S3 snapshot)
  -> Lambda: risk score + uncertainty band + cost-loss decision
  -> DynamoDB: write alerts (with idempotency key), decisions
  -> Polly -> S3: synthesize Hindi voice alert
  -> Step Functions: nudge / wait / re-nudge / flag
  -> Amplify frontend: phone mock, community dashboard, cost-loss view
  -> Farmer taps "Done" -> DynamoDB update -> dashboard refresh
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

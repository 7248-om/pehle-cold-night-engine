# Pehle implementation checklist

**Goal** — Replay one cold night, explain why three audiences act at different times, hear a Hindi advisory, confirm an action, and show two volunteers competing for one bundle.

Based on the Pehle project PDF and repository scaffold. Work down the numbered tasks. Check each box after verifying its result. The farmer loop, community dashboard and cost-loss comparison take priority over dispatch polish.

[Competition risk review](competition-review.md) · [Recorded demo plan](../content/demo_script.md)

## Already in the repository

- [x] Create the Python package, initial risk and cost-loss functions, unit test file and four Lambda entry points.
- [x] Scaffold the React tabs and replay slider.
- [x] Draft the [architecture](architecture.md), schema, workflow, SAM template, personas, Hindi copy and demo script.

The local replay and automated tests run offline. Cloud deployment and field validation remain open.

## 1. Establish a reproducible night

- [x] **01** Pick one village, coordinates, local timezone and overnight interval. Check hourly temperature at 2 m, dew point, cloud cover, wind and model availability against a sample API response. Save the raw response and a normalized fixture in [backend/data](../backend/data/) with units, provider, issue time and valid times. Verify the hours cross midnight in order and load offline. Label historical observations separately from forecasts.
  - Khandauli, Agra (27.32° N, 78.08° E), 17 Dec 2026 21:00 through 18 Dec 05:00 IST. Both GFS and ICON returned nine complete hours. [Raw response](../backend/data/khandauli.raw.json) · [Offline forecast](../backend/data/khandauli.forecast.json). Open-Meteo omitted model issue times, so `issued_at` is null. Use `fetched_at` only for capture age.
- [x] **02** Verify the local baseline (17 Dec 2026). All 7 backend tests passed with Python 3.14.2. The production build succeeded with Node 22.16.0, npm 10.9.2 and Vite 6.4.6. No fixes needed. See the [README](../README.md) for commands.
- [ ] **03** [Pre-build verification](verification-checklist.md) in progress. Event rules, Mumbai endpoints, published pricing, Hindi voice options and India SMS constraints reviewed. AWS account permissions, credits, billing alerts and live Polly playback remain pending. Bedrock deferred.
- [x] **04** Replace the crop placeholder with 3–4 crops, stages, damage thresholds, cited extension guidance and matching advisory templates. Label unsupported values as demo placeholders in data and UI.
  - [Evidence and limitations](crop-evidence.md) cover three crops. Mustard remains a labelled demo threshold.
- [x] **05** Seed a fictional community, crop assignments, zones, vulnerability, shelter capacity, collection points, stock, volunteers and labelled alert outcomes. Include enough cases for a confirmation, an escalation and a contested bundle.
  - [Offline seed](../backend/data/community.demo.json) and [replay instructions](../content/personas.md#fictional-replay-cast) cover 10 farmers, 3 zones and 2 competing volunteers.
- [x] **06** Sketch the [phone and dashboard](wireframes.html). Draft [API contracts](api.md) with [request and response JSON](api-examples.json) for replay, decisions, alerts, confirmations, dashboard, dispatch and claims. Include IDs, timestamps, states and errors.

**Checkpoint** — A teammate can load the same night and identify which inputs are sourced, assumed or simulated.

## 2. Finish the local decision engine

- [x] **07** Implement forecast parsing and validation in [ingest_forecast.py](../backend/lambdas/ingest_forecast.py). Handle missing hours, unit conversion, timeouts and stale data. Show snapshot age and stop evaluation when no usable data exists.
- [x] **08** Review [risk_model.py](../backend/src/pehle_engine/risk_model.py). Check sustained exposure for wheat. Score each hour using cloud, wind, dew-point gap and temperature. Report minimum and timing, adjusted crop margin, worst hour, risk level and reasons. Keep zone exposure separate from crop damage.
- [x] **09** Derive uncertainty from model spread or label a documented fallback assumption. Demonstrate strong disagreement widening the band and triggering Watch. Explain what change would lower each alert. See [worked example](crop-evidence.md#forecast-uncertainty-and-alert-sensitivity).
- [x] **10** [Document](cost-loss.md) how inputs yield event likelihood p. Label heuristic estimates. Configure cost C and missed loss L per audience, stage and zone. Test p > C/L below, at and above equality, plus invalid inputs.
- [x] **11** Wire [evaluate_night.py](../backend/lambdas/evaluate_night.py) to return the first crossing, action window and explanation per audience. Specify [what is known at each replay step](api.md#local-replay-clock). Label simulated forecast updates and avoid using future observations.
- [x] **12** Test clear/calm, cloudy/windy, warm, ambiguous and above-freezing air cases. Include two crop stages, a no-alert night and a deterministic three-audience replay.

**Checkpoint passed** — The [offline scenario tests](../backend/tests/test_night_scenarios.py) reproduce the same crossings and explanations twice. The synthetic Market replay triggers the farmer at 21:00 IST, shelter at 00:00 and volunteer at 03:00. All three windows expire by 05:00. These checks verify the configured rules using simulated inputs. Field accuracy remains unverified.

Run the full suite from `backend/` with `python3 -m unittest discover -s tests -v`.

## 3. Connect AWS and replay

- [x] **13** Finalize [DynamoDB keys](../infra/dynamodb_schema.md) and queries for profiles, forecasts, alerts, confirmations, zones, shelters, inventory, claims and audit events. Define replay isolation and duplicate prevention keys.
- [x] **14** Complete [SAM resources](../infra/template.yaml) for Lambda, DynamoDB, private S3, API Gateway, Step Functions and EventBridge. Configure Polly access, least-privilege roles, logs, error alarms and environment settings.
  - [Stack guide](../infra/README.md) covers the IAM preview, disabled schedule and offline checks. SAM validation and build passed locally. Cloud access and deployment remain pending.
- [x] **15** Validate and build SAM, then start the [local demo](../infra/README.md#local-demo). Seed emulated DynamoDB, upload the three synthetic snapshots to emulated S3 and verify scoped reset. Cloud deployment deferred to keep the demo free.
- [x] **16** [Local replay](../infra/README.md#replay-clock) — Route the schedule and replay clock through the same ingestion and evaluation handlers. Keep scheduling disabled during replay. Persist decisions once and test retries and backward scrubbing.
- [x] **17** Expose the agreed [local API routes](api.md) with simulated profile sessions. Validate inputs, restrict writes by role, configure frontend origins and test success, denial and conflict responses. Keep contact details out of public views and logs.
- [x] **18** Connect the React slider to the API. Show local date and time, data age, replay mode, loading and errors. Plot the shared forecast band and mark each audience’s threshold, decision time and rationale.
  - Wired [App.jsx](../frontend/src/App.jsx), [ForecastBandChart.jsx](../frontend/src/ForecastBandChart.jsx), [apiClient.js](../frontend/src/apiClient.js), and Vite proxy in [vite.config.js](../frontend/vite.config.js).

**Checkpoint** — Replay works from S3 with the weather API offline. Replaying the same step creates no duplicate alerts.

## 4. Close the farmer loop

- [ ] **19** Review [Hindi templates](../content/hindi_templates.md) for plain language, crop, stage, timing and advisory wording. Generate Polly audio, cache it in S3 and listen for correct numbers, temperatures and times.
  - [x] Show crop and stage in Hindi, support local device speech and readable text, and test private Polly cache logic offline.
  - [ ] Verify real Polly synthesis, S3 reuse and Hindi pronunciation. The local demo runs without AWS.
- [x] **20** Build the mobile alert with Hindi text, play/replay, action window, reasons, sensitivity note and Done. Keep text usable if audio fails.
- [x] **21** Persist Done with farmer ID, alert ID and timestamp. Make repeated taps safe and refresh the phone and dashboard from stored state.
- [x] **22** Finish the [escalation workflow](../infra/escalation_workflow.asl.json). Send once, wait, remind once, wait, flag and notify the coordinator. Stop on confirmation. Test confirmation during either wait and at the reminder boundary.
- [x] **23** Show confirmed count, pending list, follow-up status, anonymized neighbour prompt and labelled simulated history including false alarms. Keep unconfirmed actions pending or flagged.

**Checkpoint** — Confirm one case and leave another unanswered. Only the second receives a reminder and coordinator flag.

## 5. Add shelter and volunteer dispatch

- [x] **24** Document a [zone scoring rule](zone-priorities.md) using exposure, vulnerability and capacity. Display ranked zones, risk colours with text labels and estimated blanket and bed shortfalls.
- [x] **25** Generate a [pre-positioning plan](zone-priorities.md#blanket-distribution-plan) on threshold crossing. Map collection points, stock, destinations, quantities and unmet demand. Test insufficient stock.
- [x] **26** Implement an atomic DynamoDB claim and inventory update. Race two volunteers for one bundle. Verify one winner, one stock deduction and a useful reroute for the other volunteer.
- [x] **27** Track [donation, assignment, pickup and delivery](api.md#bundle-handoffs). Allow coordinator reassignment when demand changes, notify the affected volunteer in the demo and preserve the audit trail.

**Checkpoint** — Both volunteer screens and the coordinator view agree after a conflict, reassignment and delivery.

## 6. Verify, deploy and submit

- [ ] **28** Run unit, API and end-to-end tests. Exercise stale forecasts, failed audio, duplicate requests, delayed confirmations, concurrent claims and reset. Check mobile layout, Hindi rendering and keyboard controls.
  - [x] 17 Dec 2026, improvement branch: 65 backend unit, 27 Moto integration and 12 frontend tests pass. The Vite build and SDK walkthrough succeed. A local browser check covered the crop decision panel, Geeta's no-alert phone and the 0/8 dashboard at 375 px, with no console errors.
  - [ ] Stale forecasts, failed audio, keyboard-only use and a full reset in the browser still need a manual pass.
- [ ] **29** Publish the frontend on Amplify, configure the demo API and smoke-test from a fresh browser. Review access, secrets, consent, retention and costs. Document setup, reset and teardown.
- [ ] **30** Update personas, architecture diagram and [demo script](../content/demo_script.md). Identify real AWS operations, stored data, simulated users, history, time and delivery. Describe limitations and avoid claims of field validation.
- [ ] **31** Freeze features before recording. Rehearse a 2:50 walkthrough covering problem, setup, replay, Hindi audio, Done, dashboard, competing claims, AWS architecture and next steps. Save a backup recording.
- [ ] **32** Check the official submission requirements again. Prepare the write-up. Test repository, any hosted demo and video links as a reviewer. Submit before the deadline, save confirmation and schedule cleanup after judging.

## Optional and future work

If time remains, add a same-village two-crop comparison or reviewed Bedrock/Strands wording. Keep decisions deterministic.

After the hackathon, evaluate registered SMS, Amazon Connect IVR, WhatsApp, live shelter updates, outcome-based calibration, additional hazards and pilots with farmer groups, NGOs and municipalities.

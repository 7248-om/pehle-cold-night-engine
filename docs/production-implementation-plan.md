# Pehle: plan to become a real working website

**Status:** plan only. Nothing here is built yet.
**Written:** Fri 18 Dec 2026, against `main` at `7edecf1`.
**Goal:** replace the scripted demo with a website real people can sign in to and use:
- coordinators and an admin manage real farms;
- tonight's real forecast drives real alerts;
- farmers act on their own data.

**Deadline context:** feature freeze Sun 20 Dec 12:00 IST, submission 22:00 IST.

> Some things cannot be made "real" by writing code:
> - crop damage thresholds, protection effectiveness and money values need agronomic validation;
> - farmers' data needs their consent;
> - WhatsApp needs Meta business verification and approved templates.
>
> The plan keeps those labelled until they are validated.

---

## Progress: Track H (18 Dec 2026, branch `feature/live-mode`, local only)

Built and tested on one machine; see [live-mode.md](live-mode.md). Decisions used: the recommendations in §9 (D1 Track H, D2 email code, D3 team only, D5 demo stays default).

| ID | Done | Note |
|---|---|---|
| L1.1 roles and auth on `/v2` | Yes | Own email-code sign-in and hashed sessions instead of Cognito. It works without AWS and can move to Cognito later. |
| L1.2 users, villages, zones, invites | Yes | |
| L1.3 sign-in screens | Yes | `/?app=live`; demo kept at `/` |
| L1.4 consent | Yes | Versioned notice, stored with time |
| L2.1, L2.2, L2.4 farms and fields | Yes | The engine runs unchanged on stored farms |
| L3.1, L3.3 live forecast and evaluation | Yes | Hourly local scheduler; one alert per farm and night, in the app |
| L5.1, L5.2 admin panel | Yes | Board, farms, people, villages and zones, audit log |
| L2.3, L5.4 crop rules | Yes (19 Dec) | Versioned with reason and author; reviewed values need an `https://` source |
| L3.4 follow-up | Yes (19 Dec) | Reminder email to the farmer, then "Needs a call" on the board and an email to coordinators. Quiet hours not added: frost alerts are at night by nature. |
| L5.3 board and alert log | Partly | Board shows emailed, read and needs-a-call. No resend button: there is no delivery queue yet (L4). |
| L5.5 settings and kill switch | Yes (19 Dec) | Pause all emails with a reason; reminder and coordinator timing |
| L6.2 privacy | Partly (19 Dec) | Data export and account deletion with anonymised audit lines. Retention periods and a legally reviewed notice (DPDP Act) still need someone qualified. |
| L0.3 SSM, L3.2 EventBridge, L6.5 separate stack | Code ready (19 Dec) | `infra/live.yaml`, `scripts/aws-live.sh`, hosted `/v2` tested with Moto. Not deployed: needs AWS access ([live-mode-deployment.md](live-mode-deployment.md)). |
| L0.2 Cognito | Not needed for now | Own email-code sign-in replaces it |
| L4 WhatsApp delivery, L4.3 Polly per alert | **No** | Needs Meta business verification and templates. Email is the channel for now. |
| L6.1 security pass, L6.3 monitoring | Partly | One error alarm in `infra/live.yaml`; a full least-privilege review and SNS alerts need AWS access |

## 1. What is dummy today

| Part | Today | Where | Real version |
|---|---|---|---|
| Login | "Sign in as Sita". No password. One fictional farmer. | `LoginScreen.jsx`, `/local/session` | Real accounts with phone or email one-time code, roles and sign-out on every device |
| Sessions | Run-scoped demo tokens stored in DynamoDB with a TTL | `hosted_app.py` `HostedAPI.lookup` | Signed JWTs from Amazon Cognito, checked by the API Gateway JWT authorizer |
| Users and roles | Hard-coded actors `F07`, `C1`, `V1` | `replayConfig.js`, `local_api.py` | User records: `admin`, `coordinator`, `farmer`, each scoped to villages and farms |
| Farms and fields | One fixture farm with fields A, B and C | `backend/data/fields.demo.json` | Farms and fields created in the app, with crop, stage, area, position and an optional map pin |
| Village, zones and farmer list | Scripted JSON | `community.demo.json`, `community_seed.json` | Villages, zones and farmers created by admins and coordinators |
| Weather | Placeholder snapshot plus scripted updates, driven by the replay clock | `sample_forecast_snapshot.placeholder.json`, `forecast_updates.demo.json` | Open-Meteo fetched on a schedule for each zone and stored in S3. The `ingest_forecast.py` fetch path already exists. |
| Time | Replay ticks 20:59 → 08:00 | `REPLAY_TICKS`, `replay.py` | The real clock, Asia/Kolkata. Replay stays available as **Demo mode**. |
| Alert sending | Local only, one test phone, off by default | `backend/whatsapp.py` | A queue that sends WhatsApp templates to opted-in farmers, with retries and delivery status |
| Voice | Cached Polly clips for the demo text | `demo_voice.py`, `/pehle-voice/` | Polly synthesis per alert, cached in S3 by text hash |
| Admin panel | None | — | Users, villages, farms, fields, crop rules, alert log, audit log, settings |
| Crop rules, costs, values | Partly sourced, rest placeholders | `crops.json`, `fields.demo.json` | Admin-editable, every value with a source and a placeholder flag |
| Morning observations, plans, Done | Work, but only for the demo farm inside a replay run | `farm_work.py`, `night_flow.py` | The same logic keyed by real farm and night, not by run |

**Good news:** the engine is pure and tested. That covers risk, frost window, triage, comparison, outage and night flow, and it does not care whether the data is simulated. Most of the work is **accounts, storage, scheduling, an admin UI and delivery**, not new science.

---

## 2. Target architecture (stays on the current AWS stack)

```
Browser (React app)
  ├─ Demo mode   → existing replay API (unchanged, labelled simulated)
  └─ Live mode   → Cognito Hosted UI / OTP sign-in → JWT
                    → API Gateway HTTP API (JWT authorizer)
                      → Live API Lambda (Python, same pehle_engine)
                        → DynamoDB "pehle-live" table (single table)
                        → S3 (forecast captures, Polly audio, report PDFs)
EventBridge Scheduler
  ├─ 17:30 IST daily   → Ingest Lambda: Open-Meteo per zone → S3 → DynamoDB capture index
  ├─ 18:00–06:00 hourly → Evaluate Lambda: score every active farm → create/clear alerts
  └─ every 5 min (night) → Follow-up Lambda: reminders, escalations
SQS "alerts" queue → Sender Lambda → WhatsApp Cloud API (templates) → status webhook Lambda
Secrets: SSM Parameter Store (SecureString) for the WhatsApp token. Never in code or .env on Lambda.
```

**Why this shape:**
- It reuses the SAM template, the HTTP API, DynamoDB, S3 and Polly we already deploy.
- It needs no new servers.
- Most of it fits within AWS free-tier limits at pilot scale. Check current free-tier terms before relying on that.
- The existing Step Functions sketch (`infra/template.yaml`, disabled 21:00 schedule) shows this path was always intended.

**Demo mode stays.** Judges and the recorded video keep working on the replay. Live mode is a separate entry point ("Sign in" vs "Try the demo"), so nothing real is ever mixed with simulated data.

---

## 3. Data model (DynamoDB single table `pehle-live`)

| Entity | Key (PK / SK) | Main fields |
|---|---|---|
| User | `USER#{sub}` / `PROFILE` | role (admin, coordinator, farmer), name, phone (encrypted at rest by DynamoDB), language, village_ids, consent {version, at, channel}, status |
| Village | `VILLAGE#{id}` / `META` | name, district, state, timezone |
| Zone | `VILLAGE#{id}` / `ZONE#{zone}` | name, lat, lon (zone centroid, not farmer home), forecast models |
| Farm | `FARM#{id}` / `META` | village_id, zone_id, owner user sub, name, status |
| Field | `FARM#{id}` / `FIELD#{field}` | crop, stage, area_acres, position, depression, value_inr (placeholder flag), allowed actions |
| Resources (per night) | `FARM#{id}` / `NIGHT#{date}#RES` | people, hours each, pump windows, cloth, diesel, revision |
| Night state | `FARM#{id}` / `NIGHT#{date}` | checks, alert, work (the existing `night_flow`/`farm_work` record), revision |
| Forecast capture | `ZONE#{zone}` / `CAPTURE#{fetched_at}` | S3 key, models, fetched_at, stale flag |
| Alert | `ALERT#{id}` / `META` + GSI by farm and night | farm, night, text, channel, send status, opened_at, reminders |
| Crop rule | `RULE#{crop}#{stage}` / `V#{n}` | threshold, exposure hours, source URL, placeholder flag, editor, versioned |
| Audit event | `AUDIT#{yyyy-mm-dd}` / `{ts}#{id}` | actor, role, action, target, before/after hash. Append-only. |

**Rules:**
- Integers or Decimal only (no floats).
- Conditional writes with `revision` for every edit. The current night API already does this.
- A TTL deletes audit events and captures after the retention period (D7).

---

## 4. Admin panel

New route `/admin`, shown only to the `admin` role. Coordinators see a reduced version limited to their villages.

| Section | Admin can | Coordinator can |
|---|---|---|
| Users | Invite by phone or email, set role and villages, disable, reset sign-in, see consent record | Invite farmers to own villages |
| Villages and zones | Create and edit, set the zone point and forecast models | View |
| Farms and fields | Create, edit, archive any farm. Assign owner. | Create and edit farms in own villages |
| Crop rules | Edit threshold, exposure, source, placeholder flag. Each save is a new version with a reason. | View |
| Tonight | Live board: forecast age, farms at risk, alerts sent, opened, done, failed deliveries, follow-up queue | Same, for own villages |
| Alert log | Search by farm, date, status. Resend a failed message (rate-limited). | Same, own villages |
| Audit log | Read-only list of every change and sign-in | — |
| Settings | Alert cutoffs per audience, reminder timing, quiet hours, kill switch "pause all sending" | — |

Built with the existing UI primitives (`src/ui`), tables and forms. No new UI library.

---

## 5. Farmer experience (live)

1. **Sign up by invite.** The coordinator adds the phone, the farmer gets an SMS or WhatsApp code and sets their language. They accept consent text in Hindi and English. The text is versioned and the acceptance is stored.
2. **My farm.** The farmer adds or edits fields with crop, stage, area, and low/middle/high position. Map pin is optional.
3. **Tonight.** The real forecast at the farm's zone runs the existing check. If there is risk, the farmer gets the alert screen plus WhatsApp. Today's Message, My field, Plan, Pump outage, Done and Morning review screens are reused, driven by the real clock.
4. **History.** Past nights, the alerts received, plans made, work done, observations. A printable report.
5. **Data rights.** Download my data, delete my account. Deletion keeps only anonymised audit lines.

---

## 6. Phases and tasks

Effort is in focused developer-hours. "Par." means the task can run in parallel. Every task ends with tests, and its acceptance check must pass before it is ticked.

### Phase L0: Decisions and setup (blocking)
| ID | Task | Effort | Acceptance |
|---|---|---|---|
| L0.1 | Answer decisions D1–D8 (§9) | 0.5 | Answers recorded in this file |
| L0.2 | Create the Cognito user pool, app client and Hosted UI domain in the team account (via SAM, not by hand) | 2 | `sam validate` passes; test sign-in returns a JWT |
| L0.3 | Move secrets to SSM SecureString; add a `.env.example` entry for local use only | 1 | No secret appears in the repo or in Lambda environment variables |

### Phase L1: Accounts and roles
| ID | Task | Effort | Par. | Acceptance |
|---|---|---|---|---|
| L1.1 | JWT authorizer on a new `/v2/*` route group; `caller()` reads `sub` and `custom:role` | 3 | — | 401 without a token, 403 with the wrong role, both tested |
| L1.2 | User, Village and Zone storage plus the invite flow (admin and coordinator) | 4 | yes | Invite → code → first sign-in creates the profile; tested with Moto |
| L1.3 | Frontend sign-in and sign-out (Cognito Hosted UI with PKCE), token refresh, "Try the demo" button kept | 4 | yes | Real sign-in in the browser; demo still works without an account |
| L1.4 | Consent screen (Hindi and English), versioned and stored | 2 | yes | Cannot reach the farm screens without consent |

### Phase L2: Real farm data
| ID | Task | Effort | Par. | Acceptance |
|---|---|---|---|---|
| L2.1 | Farm and Field CRUD API with revision checks, validated like `fields.py` | 4 | — | Create, edit and archive work; invalid crop or stage → 400; another farmer's farm → 403 |
| L2.2 | `load_farm(farm_id)` returns the same shape as `load_field_fixture()`, so the engine runs unchanged | 2 | — | `build_field_plan` gives identical output for a stored copy of the demo farm |
| L2.3 | Crop rules move into versioned storage, seeded from `crops.json`, and the placeholder flag is kept | 3 | yes | Editing a rule creates a new version and an audit event |
| L2.4 | Farmer screens for My farm and fields | 4 | yes | Works at 360 px; axe clean |

### Phase L3: Real weather and scheduling
| ID | Task | Effort | Par. | Acceptance |
|---|---|---|---|---|
| L3.1 | Ingest Lambda: Open-Meteo per zone (reuse `ingest_forecast.py`), save raw and normalised data to S3, index in DynamoDB, retries and a stale flag | 4 | — | Captures appear hourly; a provider outage leaves the last good capture marked stale |
| L3.2 | EventBridge Scheduler rules (17:30 ingest, hourly evaluate 18:00–06:00, 5-min follow-up) in SAM | 2 | — | Schedules visible; a manual invoke runs end to end |
| L3.3 | Evaluate Lambda: for each active farm, run `check_fields` and `night_flow` on the real clock, write the night state, and create or clear alerts (idempotent per farm and night) | 5 | — | Running twice never duplicates an alert; tested with a fixed clock |
| L3.4 | Follow-up Lambda: reminder at the configured time, flag to coordinator, quiet hours | 3 | yes | Reuses the `escalation.py` rules; tested |

### Phase L4: Delivery
| ID | Task | Effort | Par. | Acceptance |
|---|---|---|---|---|
| L4.1 | SQS alert queue plus Sender Lambda: WhatsApp template per alert, max retries, dead-letter queue, global and per-farm rate limits, kill switch | 4 | — | A failed send goes to the dead-letter queue and shows "failed" on the board; the kill switch stops all sends |
| L4.2 | Webhook Lambda for WhatsApp status (sent, delivered, read, failed) with signature check | 3 | yes | Status shows on the alert; an unsigned call → 401 |
| L4.3 | Polly audio per alert text, cached in S3 by hash, served by a signed URL | 2 | yes | Same text → same object; no public bucket |
| L4.4 | Opt-in and opt-out ("STOP") handling | 2 | yes | An opted-out farmer gets no message; recorded in the audit log |

### Phase L5: Admin panel
| ID | Task | Effort | Par. | Acceptance |
|---|---|---|---|---|
| L5.1 | `/admin` shell, role gate, navigation | 2 | — | Farmers cannot open it (UI and API) |
| L5.2 | Users, villages, zones, farms screens | 6 | yes | CRUD works with confirmation on archive or delete |
| L5.3 | Tonight board and alert log (resend with confirmation) | 5 | yes | Numbers match the database; resend is rate-limited |
| L5.4 | Crop rules editor with sources and versions | 3 | yes | A value with no source cannot be saved as non-placeholder |
| L5.5 | Audit log viewer and settings (cutoffs, timing, kill switch) | 3 | yes | Every admin write appears in the audit log |

### Phase L6: Hardening and release
| ID | Task | Effort | Acceptance |
|---|---|---|---|
| L6.1 | Security pass: least-privilege IAM per Lambda, CORS only for the site origin, input size limits, API throttling, no personal data in logs (`safe_log_payload`) | 3 | IAM policy per function; log sample has no phone numbers |
| L6.2 | Privacy: data export and delete, retention TTLs, privacy notice (DPDP Act 2023, India; to be reviewed by someone qualified) | 3 | Delete removes the profile and farms; audit lines anonymised |
| L6.3 | Monitoring: CloudWatch alarms on errors, dead-letter queue depth, stale forecast; budget alarm | 2 | An alarm fires in a test |
| L6.4 | Tests: unit and Moto integration for every route; Playwright for sign-in, admin CRUD, the farmer night with a mocked clock; axe | 6 | All suites green in CI |
| L6.5 | Deploy separate `pehle-live` and `pehle-direct` (demo) stacks; runbook and teardown | 2 | Both URLs work; teardown script tested on a dev stack |

**Total:** about 100–115 developer-hours for a careful pilot-ready version.

---

## 7. What fits before the hackathon deadline

About 36 hours are left, shared by 3–4 people, and the video and submission still need time. Doing all of §6 before Sunday noon is **not realistic or safe**. Real farmer data and real messages also need consent, approved WhatsApp templates and a sending number, and those can't be rushed.

**Recommended split:**

| Track | When | Contents |
|---|---|---|
| **H: hackathon slice** | By Sun 12:00, only if two people can spend about 20 h each | L0.2, L1.1, L1.3 (real sign-in for team members only) · L2.1, L2.2, L2.4 (real farms and fields) · L3.1, L3.3 (live forecast and evaluation, triggered by a button or the schedule) · L5.1, L5.2 (minimal admin: users and farms). Alerts appear **in the app**; WhatsApp goes only to team members' own numbers. Demo mode stays the default for judges. |
| **P: pilot** | After submission | Everything else: delivery queue and status, consent and opt-out, full admin, audit, privacy, monitoring, field validation with a partner (KVK or agricultural university) |

If Track H is not done by the Sat 20:00 check, keep it on a branch and submit the current demo, with the plan as the roadmap. **Do not let it break the submission.**

---

## 8. Costs to check before building (verify current pricing; none of this is confirmed)
- **Cognito:** free tier for monthly active users; check the current limit and the SMS cost for phone codes (SMS is charged).
- **WhatsApp Cloud API:** business-initiated template messages are charged per message or conversation by country; check India pricing and whether the free test number allows these recipients.
- **Polly, Lambda, DynamoDB, S3, EventBridge:** small at pilot scale; set a budget alarm (L6.3).

## 9. Decisions needed before coding

| ID | Question | Recommendation |
|---|---|---|
| D1 | Track H before Sunday, or everything after submission? | Track H only if two people are free; otherwise after submission |
| D2 | Sign-in method: phone code (SMS cost) or email code (free, less farmer-friendly)? | Email code for team and admins now; phone code for farmers in the pilot |
| D3 | Who are the first real users: only the team, or a real village with consent? | Team only until consent text and data handling are reviewed |
| D4 | WhatsApp: keep the test number (own phones only) or verify a business number? | Test number until the pilot |
| D5 | Keep Demo mode as the default landing page for judges? | Yes |
| D6 | Who owns the AWS account and the Cognito pool? | The teammate who already deploys |
| D7 | Data retention: how long to keep nights, alerts and audit? | 1 season (about 6 months), then delete |
| D8 | Who reviews crop thresholds and protection advice before real use? | A KVK or agricultural university contact; until then show "placeholder" |

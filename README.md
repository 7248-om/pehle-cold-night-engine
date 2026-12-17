# Pehle (पहले): Cold-Night Decision Engine

[Implementation checklist](docs/project-tasks.md)

> **Winter Hacks 2026 (WeMakeDevs x AWS)** — Bring-your-own-idea entry combining *Paala* (frost alerts) and *Thandi Raat Dispatch* (cold-wave pre-positioning).

**Status note:** This repository is initialized from the project proposal and build plan. See [crop evidence](docs/crop-evidence.md) for potato and wheat references. The mustard cutoff and all cost weights are demo placeholders. Frost replay and alert histories include simulated data.

---

## 1. Pitch & Core Idea

Cold nights are forecast hours ahead, but action starts after the damage. **Pehle** converts one cold-night forecast and uncertainty band into timed, audience-specific actions before dawn:

1. **Smallholder farmers:** Crop-aware frost action windows with Hindi voice alerts (Amazon Polly) and "Done" confirmation loops.
2. **Shelters & outreach workers:** Priority zone list and estimated blanket/bed needs.
3. **Donation volunteers:** Ranked pre-positioning plan with atomic bundle claims (DynamoDB conditional writes) to prevent double-claiming.

Because the cost of acting ($C$) and the loss if missed ($L$) differ by audience and crop stage, Pehle applies a transparent [cost-loss threshold](docs/cost-loss.md) ($p > C / L$) to trigger alerts at different times from the same forecast.

## 2. Repository Structure

```text
.
├── backend/
│   ├── pyproject.toml                  # Python package & test config
│   ├── data/                           # Crop references, real forecast & synthetic frost scenario
│   ├── src/pehle_engine/               # Rule-based risk & cost-loss decision engine
│   ├── lambdas/                        # Lambda handler skeletons (ingest, score, confirm, claim)
│   └── tests/                          # Unit tests for core decision logic
├── infra/
│   ├── dynamodb_schema.md              # Single-table keys, query map and transaction rules
│   ├── escalation_workflow.asl.json    # AWS Step Functions nudge/re-nudge state machine
│   └── template.yaml                   # AWS SAM infrastructure
├── frontend/
│   ├── package.json                    # Frontend workspace manifest
│   └── src/                            # App views: farmer phone mock, dashboard, cost-loss, dispatch map
├── content/
│   ├── hindi_templates.md              # Hindi alert wording & Polly pronunciation checks
│   ├── personas.md                     # Researched personas (not claimed as validated)
│   └── demo_script.md                  # 3-minute demo flow & live-vs-simulated matrix
└── docs/
    ├── architecture.md                 # AWS service mapping & data flow
    └── verification-checklist.md       # Pre-build verification checklist
```

See the [DynamoDB design and offline test instructions](infra/dynamodb_schema.md) for replay isolation, alert deduplication and inventory handling.

## 3. Scope Discipline

- **Build deep:** Farmer alert loop, community dashboard, cost-loss comparison screen (with visible replay scrubber).
- **Build thin:** Shelter zone priority view, volunteer dispatch map, and conditional-write claim flow.
- **Mention only (Roadmap):** Live shelter bed SMS updates, IVR ("press 1") via Amazon Connect, WhatsApp delivery, outcome-learned thresholds.

## 4. Team Roles

1. **Risk model & data:** Forecast ingestion, radiative frost rules, uncertainty band, cited crop table.
2. **AWS pipeline:** EventBridge (or replay clock), Lambda, DynamoDB, Step Functions, S3, Polly.
3. **Frontend:** Phone mock, community dashboard, cost-loss screen, dispatch map, replay scrubber.
4. **Content & narrative:** Hindi templates, Polly audio checks, persona notes, 3-minute demo video.

## 5. Quick Start (Local)

### Run the merged demo on your Mac

Use two terminals from the repository root. Python 3.11+, make and Node 20+ are required. No AWS account is needed.

**Terminal 1** starts the Moto-backed API on port 8765.

```sh
python3 -m venv backend/.venv
backend/.venv/bin/python -m pip install './backend[dbtest]'
backend/.venv/bin/python backend/local_demo.py
```

**Terminal 2** starts the React app.

```sh
cd frontend
npm ci
npm run dev
```

Open [the app](http://localhost:5173). Confirm Sita’s alert, check the dashboard for 7/10, and try claiming B1 as both volunteers. Rewind to an earlier forecast for a read-only preview. Reset starts a new simulated run. Each computer has independent in-memory data.

For a lightweight Python-only API, start `python3 backend/lambdas/local_server.py` instead and run `VITE_API_MODE=lite npm run dev` from frontend. This switches Vite to port 8000 and uses mock identity headers and an in-memory dictionary. The default mode exercises DynamoDB transactions and S3 through Moto. Both modes use fictional identities and should stay on loopback.

### Backend tests

```bash
cd backend
python3 -m unittest discover -s tests -v
```

Snapshot mode loads the [Khandauli forecast](backend/data/khandauli.forecast.json) from [Open-Meteo](https://open-meteo.com/) for 17–18 December 2026. It is a fixed forecast for offline replay. The high-risk test uses a separate synthetic fixture.

### Local demo storage

See [local startup and reset](infra/README.md#local-demo) for the free, in-memory replay service.

### Forecast ingestion

From `backend/`, run an offline evaluation with the default snapshot or prefix the command with `FORECAST_SOURCE_MODE=live` for a network request.

```bash
PYTHONPATH=src python3 -c 'from lambdas import ingest_forecast, evaluate_night; print(evaluate_night.handler(ingest_forecast.handler({})))'
```

Snapshot mode uses 17 December 2026 at 21:00 IST by default. Supply an offset-aware `as_of` in the event or set `REPLAY_CLOCK_ISO` to change the replay time. Live mode uses the system clock. Khandauli nights span 21:00–05:00 inclusive. Before 06:00 IST, the night starts on the previous date.

Both GFS and ICON must have nine ordered hourly readings. The parser converts Fahrenheit to Celsius and m/s, mph or knots to km/h. On network failure (five-second socket timeout) or invalid data, live mode tries the last valid response in the current process, then the packaged capture. Both must cover the requested night. No persistent cache is configured yet.

Pass the entire ingestion result to the evaluator to retain warnings. Display `mode`, `as_of`, `age_minutes` and `warnings`. Age measures completed minutes since download, independent of model issuance. Demo policy flags captures at 12 hours as stale and rejects future captures or those at least 24 hours old. A 503 FORECAST_UNAVAILABLE result carries no decisions.

### Frontend (Node 20+)

```bash
cd frontend
npm install
npm run build
npm run dev
```

See [docs/verification-checklist.md](docs/verification-checklist.md) before configuring live AWS resources or citing agronomic thresholds.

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

Because the cost of acting ($C$) and the loss if missed ($L$) differ by audience and crop stage, Pehle applies a transparent **cost-loss threshold** ($p > C / L$) to trigger alerts at different times from the same forecast.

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
│   ├── dynamodb_schema.md              # Single-table / entity key design
│   ├── escalation_workflow.asl.json    # AWS Step Functions nudge/re-nudge state machine
│   └── template.yaml                   # AWS SAM / CloudFormation starter template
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

### Backend (Python 3.11+)

```bash
cd backend
python3 -m unittest discover -s tests -v
```

Snapshot mode loads the [Khandauli forecast](backend/data/khandauli.forecast.json) from [Open-Meteo](https://open-meteo.com/) for 17–18 December 2026. It is a fixed forecast for offline replay. The high-risk test uses a separate synthetic fixture.

### Frontend (Node 20+)

```bash
cd frontend
npm install
npm run build
npm run dev
```

See [docs/verification-checklist.md](docs/verification-checklist.md) before configuring live AWS resources or citing agronomic thresholds.

# Pehle · पहले

[Watch the 2:13 demo with Field plan](https://github.com/7248-om/pehle-cold-night-engine/blob/main/content/Pehle-field-plan.mp4) · [Original 1:43 demo](https://github.com/7248-om/pehle-cold-night-engine/blob/main/content/Pehle-demo.mp4) · [Verification results](https://github.com/7248-om/pehle-cold-night-engine/blob/main/docs/evidence/hosted-replay.md)

**One cold night. Three decisions before dawn.** In a simulated Khandauli village, Sita needs time to review a frost advisory. A shelter has to prepare supplies. Two volunteers might reserve the same five blankets. Pehle shows when each decision becomes worthwhile and records who responded.

[Open the Sydney demo](https://825wnn933i.execute-api.ap-southeast-2.amazonaws.com) · [Run locally](#quick-start) · [Decision rule](docs/cost-loss.md) · [Adapt to your village](docs/adapt.md) · [Demo script](content/demo_script.md) · [Project checklist](docs/project-tasks.md) · [Competition review](docs/competition-review.md)

## Field plan

[Open Sita’s farm at midnight](https://825wnn933i.execute-api.ap-southeast-2.amazonaws.com/?tab=fields&at=00:00). Add three pump hours and one crew hour to include mustard alongside potatoes. Switch on **Conservative margin** to see why the longer run no longer fits. These [illustrative calculations](docs/field-plan.md) dispatch no actions.

![Midnight Field plan with forecast chart and crew and pump constraints](docs/evidence/field-plan.png)

## What to try

Open [story mode](http://localhost:5173/?story=1) for a seven-step guided tour, or follow these steps yourself:

1. Start on the Market replay at 21:15 IST. One of three models reaches the demo crop boundary. This crosses Sita’s 20% review cutoff while shelter and volunteer thresholds remain unmet.
2. On **Overview**, choose **Open farmer phone**. Read or play the Hindi message and tap **Done**. In **Community**, confirmations increase from zero to one out of eight alerts. This records acknowledgment only.
3. Move to midnight and open **Dispatch**. There are 27 missing blankets across shelters and 15 at collection points. The plan leaves 12 still needed.
4. Move to 03:00 IST. Select **Race Isha and Kabir for B1** in dispatch. One reservation deducts five blankets. The other volunteer can accept B2.
5. Move to 05:00 IST. **The night so far** timeline shows each action window with alert sends, reminders, flags, confirmations and bundle claims. The **Night report** lists when each action started, who still needs a visit and the blanket shortfall.

The **Forecast & cutoffs** screen draws a cutoff ladder (each audience's score at 21:00, 00:00 and 03:00 against its cutoff) and also compares Pehle with one cold-night alarm for everyone. That illustrative rule fires at 21:00 for every audience, while Pehle starts the farmer at 21:00, shelters at 00:00 and volunteers at 03:00. In the page footer, **Show AWS calls** lists the DynamoDB and S3 operations behind each step, emulated locally by Moto. **How it runs** marks each step as emulated, local, defined in SAM but not deployed, or not built.

Other views:

- **सरल / Simple** and **बड़ा / 125%** on the farmer phone toggle an icon-first card and 125% text scale; the full view also includes a collapsed **SMS template preview** showing UCS-2 segment counts and a DLT note (no SMS is sent). The icons have not been tested with farmers.
- **Community** starts with ranked next actions for the coordinator (including same-zone confirmed neighbour check-in suggestions when available) and lists screened unalerted wheat farmers in **Why not alerted?**.
- Links such as `http://localhost:5173/?at=03:00&tab=dispatch` open a given time and screen (`overview`, `forecast`, `fields`, `farmer`, `community`, `dispatch`, `report`; older `cost-loss` and `dashboard` links still work). Earlier times in an existing run open as read-only previews.
- The farmer phone has a collapsed **keypad menu** (1 = Done, 2 = hear again) and an **Offline (simulated)** switch: Done taps queue on the phone and **Sync** sends them, recorded once. No network or phone call is involved.
- **Community** also has a printable **call list** (names and zones only), the night's **alert load**, and a **हिंदी (draft)** switch. The Hindi has not been reviewed by a fluent speaker.
- **Forecast & cutoffs** has an **Explore further** section with **What if the cutoff were different?**, **Three crops, one night** (mustard is a demo placeholder) and **Does it cry wolf on a mild night?**, which points to a saved December forecast that crosses no cutoff.
- **Dispatch** is split into Need, Plan and Act. **Act** shows the race as two cards (who reserved, who was refused and which bundle they are offered). It also has a schematic **zone map** (not to scale), and the coordinator can **Record shelter receipt** for a delivered bundle.
- The **Dawn report** screen has **Print night report** and **Download night log (JSON)** buttons (the exported JSON is marked `"simulated"`). The [baseline screenshots](docs/evidence/README.md) are a fallback for recording.

## Where AWS runs

The temporary Sydney deployment serves the website and replay through API Gateway and one Lambda. DynamoDB records confirmations and conditional blanket reservations. Private S3 stores forecast snapshots. The farmer phone plays matching Hindi MP3s generated with Amazon Polly. The [direct stack](infra/direct.yaml) stops serving requests at 00:00 IST on 21 December 2026. Use the local replay afterward. See the [deployment guide](docs/aws-deploy.md#direct-https-deployment-for-sydney).

The default replay uses the [AWS SDK for Python](https://github.com/boto/boto3) to read and write forecast snapshots and transact inventory changes. [Moto](https://github.com/getmoto/moto) emulates S3 and DynamoDB locally. The [AWS SAM template](infra/template.yaml) builds locally and passes `sam validate --lint` ([saved output](docs/evidence/sam-build.txt): built locally, not deployed). No AWS account is required for this path.

The people, alert history, January weather and delivery are simulated. The device can provide Hindi speech when a matching recording is unavailable. The direct stack uses a manually advanced clock and no Step Functions workflow. The default **Forecast-driven** mode starts with empty alert and confirmation records. The engine screens ten farmers and sends eight in-app alerts. Select Geeta’s wheat profile to see why she has no alert. **Scripted practice** starts a separate run with ten seeded alerts and six confirmations. No messages are sent to real people.

[Crop evidence](docs/crop-evidence.md) explains the screening assumptions. Model agreement and illustrative costs support a demonstration. They cannot establish frost probabilities, savings or field effectiveness.

## Quick start

Python 3.11+ and Node 20+ are required. No AWS account is needed. From the repository root, run:

```sh
./scripts/demo.sh
```

The first run creates `backend/.venv` and installs the API and frontend packages. It then starts both servers and prints the app and story-mode links. Ctrl+C stops both. On 18 Dec 2026 a fresh clone of this branch reached a working app in about 25 seconds on macOS with Python 3.14 and Node 20.

To start the servers separately, use two terminals from the repository root.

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

Open [the app](http://localhost:5173). Confirm Sita’s alert, check the dashboard for 1/8, and try claiming B1 as both volunteers. Rewind to an earlier forecast for a read-only preview. Reset starts a new simulated run. Each computer has independent in-memory data.

For a lightweight Python-only API, start `python3 backend/lambdas/local_server.py` instead and run `VITE_API_MODE=lite npm run dev` from frontend. This switches Vite to port 8000 and uses mock identity headers and an in-memory dictionary. The default mode exercises DynamoDB transactions and S3 through Moto. Both modes use fictional identities and should stay on loopback.

### Reproduce the AWS SDK walkthrough

From the repository root with the backend dependencies installed, run the following. This uses a fresh isolated replay and leaves the browser session untouched.

```sh
backend/.venv/bin/python backend/showcase.py
```

An isolated comparison starts with an empty alert store. The December forecast produces zero triggers. Processing the synthetic January forecast twice creates one farmer alert. The separate community replay checks all three first crossings, the confirmation change, the B1 conflict and remaining inventory. It counts SDK operations during execution. The two claim attempts here are sequential. The separate integration tests exercise competing reads.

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

### Optional offline Hindi narration

Before starting Vite or building, run `python3 backend/demo_voice.py mac` on a Mac with Lekha installed. For Amazon Polly, use `python3 backend/demo_voice.py polly` with the AWS CLI profile `pehle` and access to speech synthesis in the configured project region. This may consume credits for up to six requests per uncached run. Playback uses local files and needs no AWS credentials.

The pack covers three crops at 1 and 3 AM. Only an exact text match selects a recording. Other messages retain device speech and readable text. Generated files stay on the build machine and are included in the frontend build. Teammates running from source can generate their own pack or skip this step.

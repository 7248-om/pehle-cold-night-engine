# Pehle · पहले

**One cold night, one farm.** Sita receives a frost warning in Hindi, enters tonight’s resources and compares possible work across three fields.

[Watch the 1:42 farm replay](content/Pehle-farm.mp4) · [Open the live site on AWS](https://92ye5wnf18.execute-api.ap-southeast-2.amazonaws.com/?app=live) (sign-in needed) · [Run locally](#quick-start) · [Farmer walkthrough](content/demo_script.md) · [Planning assumptions](docs/field-plan.md) · [Decision rule](docs/cost-loss.md)

## Try the farmer workflow

1. Sign in as Sita at 9:15 PM. Open **Message → Open message → See what to do**.
2. Keep three people, two hours each and pump availability from 1 to 7 AM. Press **Make my plan**. Leaving diesel empty means there is enough. The next job shows first, with one **Done** button; every number is under **Numbers and details**.
   At the top of **My field**, **Play the night** shows the forecast temperature of each field hour by hour, with the saved work drawn on it. The drawing is an illustration; it does not predict that the work succeeds.
   At 8:00 AM, tap **I see a change** for a field and save. You can then add photos and press **Make claim document** for a page to print or save as a PDF. It supports a claim; it is not an official form or proof of frost damage. Photos stay in the browser tab.
   **Is a plant sick?** on My field sends one photo to Google's Gemini API and shows a plain-language answer with safe next steps. It is off until `GEMINI_API_KEY` is set in `.env` and the server is restarted. The server removes location data, refuses answers that name a chemical or dose, and never lets the answer change the frost plan. On Google's free plan, photos may be used to improve Google's products and seen by reviewers.
3. Use **Demo** to advance to midnight. **The forecast changed** shows the saved potato cover task beside the new irrigation advice. Choose **Use the new plan** or **Keep my plan**.
4. Advance to 8 AM and record the simulated work. Return to 5 AM to check the earlier read-only view.

For offline playback in the production build, wait for **Ready offline in this tab** before disconnecting. Keep the tab open. A completion recorded offline is queued for reconnection. A stale revision requires review. The saved copy uses tab storage, so closing the tab can lose pending work.

| Midnight comparison | Morning observations |
|---|---|
| ![Original and proposed work](docs/evidence/farm-replan.png) | ![Observations by field](docs/evidence/farm-review.png) |

## Village and planning tools

The **Weather & danger levels** screen draws a cutoff ladder (the crop score at 21:00, 00:00 and 03:00 against its cutoff) and compares Pehle with one cold-night alarm that ignores the crop. In the page footer, **Show AWS calls** lists the DynamoDB and S3 operations behind each step, emulated locally by Moto. **How it runs** marks each step as emulated, local, defined in SAM but not deployed, or not built.

Other views:

- **सरल / Simple** and **बड़ा / 125%** on the farmer phone toggle an icon-first card and 125% text scale; the full view also includes a collapsed **SMS template preview** showing UCS-2 segment counts and a DLT note (no SMS is sent). The icons have not been tested with farmers.
- **Community** starts with ranked next actions for the coordinator (including same-zone confirmed neighbour check-in suggestions when available) and lists screened unalerted wheat farmers in **Why not alerted?**.
- Links such as `http://localhost:5173/?at=03:00&tab=community` open a given time and screen (`alert`, `overview`, `forecast`, `fields`, `farmer`, `community`, `report`; older `cost-loss` and `dashboard` links still work). Earlier times in an existing run open as read-only previews.
- The farmer phone has a collapsed **keypad menu** (1 = Done, 2 = hear again) and an **Offline (simulated)** switch: Done taps queue on the phone and **Sync** sends them, recorded once. No network or phone call is involved.
- **Community** also has a printable **call list** (names and zones only), the night's **alert load**, and a **हिंदी (draft)** switch. The Hindi has not been reviewed by a fluent speaker.
- **Forecast & cutoffs** has an **Explore further** section with **What if the cutoff were different?**, **Three crops, one night** (mustard is a demo placeholder) and **Does it cry wolf on a mild night?**, which points to a saved December forecast that crosses no cutoff.
- The **Dawn report** screen has **Print night report** and **Download night log (JSON)** buttons (the exported JSON is marked `"simulated"`). The [baseline screenshots](docs/evidence/README.md) are a fallback for recording.

## Where AWS runs

The [live site](https://92ye5wnf18.execute-api.ap-southeast-2.amazonaws.com/?app=live) runs on AWS in Sydney, with accounts and real forecasts. It needs an approved account, so use the [local replay](#quick-start) to try Pehle without signing in. Its [stack](infra/live.yaml) uses API Gateway, Lambda, DynamoDB, private S3 storage, EventBridge Scheduler and Amazon SES.

An earlier, temporary Sydney deployment served the website and replay through API Gateway and one Lambda. DynamoDB records confirmations. Private S3 stores forecast snapshots. The farmer phone plays matching Hindi MP3s generated with Amazon Polly. The [direct stack](infra/direct.yaml) stops serving requests at 00:00 IST on 21 December 2026. Use the local replay afterward. See the [deployment guide](docs/aws-deploy.md#direct-https-deployment-for-sydney).

The default replay uses the [AWS SDK for Python](https://github.com/boto/boto3) to read and write forecast snapshots and record alerts and confirmations. [Moto](https://github.com/getmoto/moto) emulates S3 and DynamoDB locally. The [AWS SAM template](infra/template.yaml) builds locally and passes `sam validate --lint` ([saved output](docs/evidence/sam-build.txt): built locally, not deployed). No AWS account is required for this path.

The people, alert history, January weather and delivery are simulated. The device can provide Hindi speech when a matching recording is unavailable. The direct stack uses a manually advanced clock and no Step Functions workflow. The default **Forecast-driven** mode starts with empty alert and confirmation records. The engine screens ten farmers and sends eight in-app alerts. Select Geeta’s wheat profile to see why she has no alert. **Scripted practice** starts a separate run with ten seeded alerts and six confirmations. No messages are sent to real people by default. You can switch on [one WhatsApp alert to your own phone](docs/whatsapp.md).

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

Open [the app](http://localhost:5173). Confirm Sita’s alert and check the village list for 1/8. Rewind to an earlier forecast for a read-only preview. Reset starts a new simulated run. Each computer has independent in-memory data.


### Reproduce the AWS SDK walkthrough

From the repository root with the backend dependencies installed, run the following. This uses a fresh isolated replay and leaves the browser session untouched.

```sh
backend/.venv/bin/python backend/showcase.py
```

An isolated comparison starts with an empty alert store. The December forecast produces zero triggers. Processing the synthetic January forecast twice creates one farmer alert. The separate community replay checks the first crossing and the confirmation change. It counts SDK operations during execution.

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

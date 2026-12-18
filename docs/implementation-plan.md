# Pehle implementation plan · Winter Hacks finish

Drafted 18 December 2026 against `main` at `10e03a1`. **Status: Option C built on `demo/before-dawn`.** See [section 0](#0-status-and-team-handoff) for what is done, what is left and how teammates can pick up tasks.

The submission window closes at midnight at the end of Sunday 20 December 2026. The internal target is **22:00 IST on Sunday**. That leaves about two and a half working days.

Related: [project tasks](project-tasks.md) · [competition review](competition-review.md) · [verification checklist](verification-checklist.md) · [architecture](architecture.md) · [demo script](../content/demo_script.md)

## Contents

0. [Status and team handoff](#0-status-and-team-handoff)
1. [Baseline verified on 18 December](#1-baseline-verified-on-18-december)
2. [Current-state assessment](#2-current-state-assessment)
3. [Idea discovery](#3-idea-discovery)
4. [Prioritisation](#4-prioritisation)
5. [Product direction](#5-product-direction)
6. [Hackathon evaluation](#6-hackathon-evaluation)
7. [Task plan by phase](#7-task-plan-by-phase)
8. [File change map](#8-file-change-map)
9. [Demo plan](#9-demo-plan)
10. [Verification plan](#10-verification-plan)
11. [Safety and product integrity](#11-safety-and-product-integrity)
12. [Schedule, freeze and submission](#12-schedule-freeze-and-submission)
13. [Decisions needing approval](#13-decisions-needing-approval)

---

## 0. Status and team handoff

Updated 18 Dec 2026. **Start here if you are picking up work.** Sections 1–13 below are the original plan; this section says what is done, what is left, and how to take a task.

### 0.1 Where things stand

- All Option C build tasks were merged into `main` in PR #4 (`00024b9`), all six **Should** improvements (`T3.1`, `T6.1`, `T6.2`, `N01`, `N02`, `N03`) are built and verified on `main`, and five independent optional tasks (`N05`, `N06`, `N07`, `N10`, `T4.3`) are implemented and verified.
- Tag `demo-baseline-2026-12-18` marks a version checked before the polish work. Use it if a late change breaks the demo: `git checkout demo-baseline-2026-12-18`.
- **Feature freeze: Sunday 20 Dec, 12:00 IST.** After that, bug fixes only. Submission target: Sunday 22:00 IST.

### 0.2 What is done

| Task | What it gives you | Where to look |
| --- | --- | --- |
| T0.1–T0.3 | Servers restarted from merged code, working branch, baseline tag and screenshots | [docs/evidence](evidence/README.md) |
| T1.1 Story mode | Six guided steps; `?story=1` turns it on; `?at=03:00&tab=dispatch` opens a time and tab | `StoryBar.jsx`, `replayConfig.js` |
| T1.2 One rule vs Pehle | Table: one cold-night rule alerts everyone at 21:00; Pehle starts farmer 21:00, shelter 00:00, volunteers 03:00 | `Counterfactual.jsx` |
| T1.3 Demo script | 2:45 script around story mode, with recovery lines | [demo_script.md](../content/demo_script.md) |
| T2.1 Wording | Names instead of ids, readable percentages, clearer conflict messages | across the app |
| T2.2 Chart | Forecast chart readable on phones; models differ by dash pattern, not only colour | `ForecastBandChart.jsx`, `chartLayout.js` |
| T2.3 Visual style | Shared tokens, dark "before dawn" header, light page in dark-mode browsers | `theme.css` |
| T3.1 What changed | Shows Model D arrival at 00:00 and forecast revision at 03:00 with before/after scores and flips | `RevisionDiff.jsx`, `revisionDiff.js` |
| T4.1 Simple farmer card | "सरल / Simple" view: audio first, icons, clock for the deadline, one big Done button | `SimpleCard.jsx` |
| T4.3 SMS preview | Collapsed Hindi SMS template preview with UCS-2 segment count and India DLT notice | `SmsPreview.jsx`, `smsPreview.js`, `FarmerPhone.jsx` |
| T5.1 Next actions | Ranked to-do list for the coordinator, each with its reason | `NextActions.jsx`, `nextActions.js` |
| T6.1 Lock volunteer claims | Disables bundle claims until 03:00 IST in Forecast-driven mode; Scripted practice stays open | `claimGate.js`, `Fulfillment.jsx`, `App.jsx` |
| T6.2 Reroute reason | Explains why the fallback bundle (e.g. B2) is offered using zone name and priority | `rerouteReason.js`, `App.jsx` |
| T7.1 Timeline | The whole night on one strip: windows, alerts, reminders, flags, confirmations, claims | `NightTimeline.jsx`, `timeline.js` |
| T7.2 AWS call panel | "Show AWS calls" lists each DynamoDB and S3 call (Boto3 → Moto) | `AwsTrace.jsx`, `backend/aws_trace.py` |
| T7.3 Night report | Dawn summary, pilot questions, print button | `DawnReport.jsx`, `dawnReport.js` |
| T7.4 How it runs | Each step marked emulated, local, defined in SAM but not deployed, or not built | `HowItRuns.jsx`, `architecture.js` |
| T8.2 Accessibility | 44 px targets, focus outline, reduced motion, `lang="hi"` | `night.css` |
| T8.3 Degraded modes | Banner when the server is down, data-age badge, "Start a new run" | `serviceNotice.js` |
| T9.1 One command | `./scripts/demo.sh` sets up and starts everything | `scripts/demo.sh` |
| T10.1 Docs | README, submission write-up, architecture "what runs today" table | |
| N01 Why not alerted | Lists screened unalerted wheat farmers on Community Dashboard with crop boundary and model counts | `forecast_alerts.py`, `local_api.py`, `run_store.py`, `CommunityDashboard.jsx` |
| N02 Presenter shortcuts | Arrow keys `←` `→` step through Story mode, ignoring focused form controls | `StoryBar.jsx`, `story.js` |
| N03 Glossary pop-ups | Tap/keyboard definitions for cost-loss, model agreement, effective leaf temperature and action window | `GlossaryTerm.jsx`, `glossary.js` |
| N05 Village adaptation guide | Explains which JSON files hold village, crop, shelter, stock and cost-loss data and how to verify edits | [docs/adapt.md](adapt.md) |
| N06 Download night log | Exports simulated night summary, alert events, unalerted farmers and dispatch events as JSON | `DawnReport.jsx`, `dawnReport.js` |
| N07 Farmer phone 125% text | "बड़ा / 125%" toggle scaling phone text without overflowing at 375 px, saved per session | `FarmerPhone.jsx`, `phonePrefs.js`, `night.css` |
| N10 Neighbour check-in | Suggests same-zone confirmed farmers who could check on flagged neighbours without sharing contact details | `nextActions.js`, `NextActions.jsx` |
| N04 Printable call list | Collapsed call list under Next actions (flagged first, names and zones only) with "Print call list" that prints only the list | `CallList.jsx`, `callList.js`, `night.css` |
| N11 What-if cutoffs | Cost-Loss tab table: for cutoffs 10–60%, when each audience would start, from scores already computed; later captures show "Not yet" | `WhatIfCutoffs.jsx`, `whatIf.js` |
| T3.2 Three crops | Potato, mustard (demo placeholder) and wheat side by side for one night, models over boundary per capture | `CropCompare.jsx`, `cropCompare.js` |
| T3.3 Mild night (light) | Collapsed "Does it cry wolf?" panel: the saved December Open-Meteo forecast has an 8.3°C air minimum; `showcase.py` runs it and no cutoff is crossed | `WarmNight.jsx`, `warmNight.js` |
| T4.2 Keypad menu | Simulated phone keypad: 1 = Done, 2 = hear again (local voice or text), others re-read the menu | `IvrKeypad.jsx`, `ivr.js` |
| T5.2 Alert load | Line under alert history: alerts and reminders per farmer tonight, plus the simulated past false-alarm record | `CommunityDashboard.jsx`, `alertLoad.js` |
| T6.3 Zone map | Schematic (not to scale) map of points, zones and bundle routes on the dispatch tab; stacks vertically on phones | `ZoneMap.jsx`, `zoneMap.js` |
| T6.4 Shelter receipt | Coordinator records "Shelter receipt" on a delivered bundle (`verify` dispatch action, both backends); audit names the shelter | `fulfillment.py`, `Fulfillment.jsx`, [api.md](api.md) |
| N08 Hindi labels (draft) | "हिंदी (draft)" switch on the coordinator dashboard, call list and next actions; rule-made reasons stay English | `coordLabels.js`, `CommunityDashboard.jsx` |
| N09 Offline queue | "Offline (simulated)" switch on the farmer phone queues Done taps; Sync replays them and the idempotent API keeps one record | `FarmerPhone.jsx`, `offlineQueue.js` |

| T6.5 Approval gate | Optional hold/approve for volunteer claims, off by default | `fulfillment.py`, `Fulfillment.jsx`, `claimGate.js` |
| T8.1 Browser test | Playwright golden path, phone check and axe scan | `frontend/e2e/golden.spec.js` |
| T9.2 SAM build | `sam build` and `sam validate --lint` output | [sam-build.txt](evidence/sam-build.txt) |
| Hosted mode (for T9.3) | Same replay router on real DynamoDB/S3 via Lambda, CloudFront site, `VITE_DEPLOYMENT=aws` labels | `hosted_app.py`, `infra/template.yaml`, [aws-deploy.md](aws-deploy.md) |

Known gaps in done work: the night report does not count cleared alerts or resolved conflicts (no record exists to count); older screens still use inline styles; no automated accessibility scan; the script has not been timed aloud. The N08 Hindi is unreviewed. H4 ran before N04–N11, T3.2–T6.4 were added (18 Dec): each was checked in the browser on its own,; the golden path was re-run once on `362bdbd` and matched (see the verification checklist). The local Moto server slows down after many resets in one session: restart it before recording.

### 0.3 How to pick up a task

1. Write your name in the **Owner** column of the board below and tell the team.
2. Get the code and start the app:
   ```bash
   git fetch && git checkout demo/before-dawn && git pull
   ./scripts/demo.sh
   ```
   Open http://localhost:5173. If the page says the server can't be reached, rerun the script.
3. Make a branch from `demo/before-dawn` named after the task, for example `task/t6.1-gate-claims`.
4. Before you push, run all four checks. All must pass:
   ```bash
   (cd backend && python3 -m unittest discover -s tests)
   (cd backend && .venv/bin/python -m unittest discover -s integration)
   node --test frontend/tests/*.test.js
   (cd frontend && npx vite build)
   ```
5. Open a pull request into `demo/before-dawn`, not `main`. Keep it to one task.

**Rules for every task**

- Everything is simulated. Label new numbers or results "simulated" or "in this replay".
- Never write or say: frost probability, crops or lives saved, SMS delivered, deployed on AWS, Amazon Polly voice, validated with farmers, AI-powered.
- No real AWS calls, no paid services, no real farmer data. Anything needing credentials goes to the team lead first.
- A backend change must be made in **both** backends: `backend/local_api.py` (Moto mode) and `backend/src/pehle_engine/run_store.py` (lite mode), with tests in both suites.
- After a Python change, restart the API. Frontend changes reload on their own.
- Do not change engine thresholds or the synthetic forecast. The demo numbers (8 of 10 alerted, 27/15/12 blankets) depend on them.
- New behaviour needs a test. Pure logic goes in a small `.js` file with a `frontend/tests/*.test.js` file, like `timeline.js`.

### 0.4 Task board

Priority: **Must** = needed to submit · **Should** = clear improvement, do before freeze if time allows · **Could** = only if everything above is done. "Needs OK" = ask the team lead before starting.

| ID | Task | Priority | Time | Needs | Owner |
| --- | --- | --- | --- | --- | --- |
| H1 | Open the PR and review the branch | Done, partly | 1 h | | PR #4 merged. Jaice's 51 commits reviewed 18 Dec; one regression fixed (`bdfda46`). A human click-through is still worth doing |
| H2 | Time the demo script aloud | Must | 0.5 h | | Script updated for new features (279 words). Reading it aloud with a stopwatch is left |
| H3 | Clean-clone test on a second laptop | Done, partly | 0.5 h | | Passed in an empty folder on one Mac; a second laptop is still to do |
| H4 | Manual golden-path check, twice (T8.4) | Done | 1 h | H3 | Both runs matched. See [verification checklist](verification-checklist.md#demo-checks--18-dec-2026) |
| H5 | Rehearse and record (T10.2) | Must | 4 h | H2, H4 | |
| H6 | Submit (T10.3) | Must | 1 h | H5 | |
| T6.1 | Lock volunteer claims until 03:00 | Done | 2 h | | |
| T3.1 | "What changed" panel at 00:00 and 03:00 | Done | 2.5 h | | |
| T6.2 | Say why the other volunteer gets B2 | Done | 1 h | | |
| N01 | "Why not alerted?" for the two wheat farmers | Done | 1.5 h | | |
| N02 | Presenter keyboard shortcuts | Done | 1 h | | |
| N03 | Glossary pop-ups for hard terms | Done | 1.5 h | | |
| T6.3 | Schematic zone map | Done | 4 h | | |
| T9.2 | `sam build` evidence (no deploy) | Done | 1 h | SAM CLI installed | SAM CLI 1.175.0; build and lint output in `docs/evidence/sam-build.txt` |
| T8.1 | Automated browser test with Playwright | Done | 3 h | OK given 18 Dec | `npm run e2e` in `frontend/`: golden path, phone width, axe on each tab. 7/7 twice in a row on a fresh API |
| N04 | Coordinator call list, printable | Done | 1.5 h | | |
| N05 | "Adapt Pehle to your village" guide | Done | 2 h | | |
| N06 | Download the night log | Done | 1.5 h | | |
| N07 | Large-text mode on the farmer phone | Done | 1 h | | |
| N08 | Hindi labels for the coordinator screens | Done, draft | 3 h | Hindi reviewer | Built; a fluent Hindi speaker must review `coordLabels.js` before it is called anything but draft |
| N09 | Simulated offline queue (I22) | Done | 3 h | | |
| N10 | Neighbour check-in suggestion (I13) | Done | 2 h | | |
| N11 | "What if the cutoff were different?" table | Done | 2 h | | |
| T3.2, T3.3, T4.2, T5.2, T6.4 | Original optional tasks (section 7) | Done | 1–3 h each | | T3.3 is the lighter option: a panel plus `showcase.py`, not a second replay |
| T6.5 | Coordinator approval gate | Done | 3 h | | Optional and off by default, so the golden path is unchanged: **Hold claims for my approval**, then **Approve pickup plan**, once per night, audited, both backends |
| T4.4, T9.3 | Real Polly and hosted AWS website | Ready, waiting for credentials | 1 h once keys exist | AWS access key (profile `pehle`), team OK | Code, template, scripts and runbook done: [aws-deploy.md](aws-deploy.md). Not deployed yet. Nothing may say "deployed on AWS" until the smoke test has passed |

### 0.5 Task cards: must do before submitting

#### H1 · Open the PR and review the branch

- **Why:** 48 commits sit on `demo/before-dawn`; `main` does not have them. The submission should point at reviewed code.
- **Steps:** open a PR from `demo/before-dawn` into `main`. One teammate who did not write the code clicks through all four tabs and story mode, reads the diff of `App.jsx`, and leaves comments. Fix comments on the branch. Merge only when the team agrees.
- **Done when:** PR approved by one teammate, all checks pass, merged before the freeze.

#### H2 · Time the demo script aloud

- **Why:** the script has 265 spoken words planned for 2:45, but nobody has read it with the clicks.
- **Steps:** open `http://localhost:5173/?story=1` in a fresh browser window. Read [demo_script.md](../content/demo_script.md) aloud while clicking, with a stopwatch. Note each step's real time in the table.
- **Done when:** a full run is under 2:50. If it is over, cut words from steps 1 and 6 first, not from the honesty lines.

#### H3 · Clean-clone test on a second laptop

- **Why:** the demo must work for a judge who clones the repo, not only on the laptop that built it.
- **Steps:** on a laptop that has never run the project: `git clone`, `git checkout demo/before-dawn`, `./scripts/demo.sh`. Write down anything you had to install or fix.
- **Done when:** the app opens at 21:15 with no manual fixes, or the README lists the missing step.

#### H4 · Manual golden-path check, twice (T8.4)

- **Why:** catches anything that only breaks on a second run, and proves the demo is repeatable.
- **Steps:** with a fresh run, check each line and tick it. Then press **Reset demo** and do it again.
  1. 21:15: farmer card says window open; shelter and volunteer waiting.
  2. Farmer Phone: Sita's Hindi message shows; tap Done; Community Dashboard shows 1 of 8 confirmed.
  3. 00:00: seven farmers flagged; next actions list them with reasons; shelter plan shows 27 needed, 15 covered, 12 short.
  4. 03:00: race for B1 gives one reservation and one "already taken" message offering B2; Market hall stock goes 10 → 5; AWS panel shows `TransactWriteItems`.
  5. 05:00: timeline shows the whole night; night report numbers match the dashboard and dispatch tabs.
- **Done when:** both runs match, except who wins the race. Paste the ticked list into `docs/verification-checklist.md`.

#### H5 · Rehearse and record (T10.2)

- **Steps:** two timed rehearsals. On the recording machine, check whether a Hindi voice plays; if not, use the text line from the script. Zoom 125%, captions on. Record a main take and a backup take. Watch both back.
- **Done when:** a take under three minutes, audio clear, every result described as simulated.

#### H6 · Submit (T10.3)

- **Steps:** follow the [ready-to-submit checklist](#ready-to-submit-checklist). Open the repo and video in a signed-out browser window. Make sure the write-up in [submission.md](../content/submission.md) matches the video. Save the receipt.
- **Done when:** receipt saved before 22:00 IST Sunday.

### 0.6 Task cards: improvements to build

#### T6.1 · Lock volunteer claims until 03:00

- **Problem:** in the dispatch tab, volunteers can claim bundles at 00:00, before the volunteer window opens at 03:00. A judge who notices will ask why the cutoff matters.
- **Steps:** in `Fulfillment.jsx`, read the volunteer decision (passed down from `App.jsx`). If its timing state is not open, disable the claim buttons and show "Pickup window opens 03:00 IST". Keep the existing "Scripted practice" mode able to claim at any time. Frontend only; don't change the backend.
- **Test:** add a small helper (for example `canClaim(decision, practice)`) with a test file.
- **Done when:** at 00:00 claim buttons are disabled with the message; at 03:00 they work; story step 5 still works.
- **Status (18 Dec 2026):** done in `claimGate.js`, `Fulfillment.jsx`, `App.jsx`, and `frontend/tests/claimGate.test.js`.

#### T3.1 · "What changed" panel at 00:00 and 03:00

- **Problem:** at 00:00 a fourth model arrives and scores change; at 03:00 the forecast is revised. Nothing says so.
- **Steps:** add `revisionDiff.js` that takes the previous and current decisions and returns, per audience, score before, score after and whether the decision flipped. Show it in a small `RevisionDiff.jsx` card above the cost-loss chart. Fetch the earlier tick's decisions the same way the read-only preview does.
- **Test:** `frontend/tests/revisionDiff.test.js` with two small JSON fixtures.
- **Done when:** at 00:00 the card names the new model and says the shelter decision crossed its cutoff.
- **Status (18 Dec 2026):** done in `revisionDiff.js`, `RevisionDiff.jsx`, `App.jsx`, and `frontend/tests/revisionDiff.test.js`.

#### T6.2 · Say why the other volunteer gets B2

- **Problem:** the losing volunteer is offered B2, but not why.
- **Steps:** in the conflict message in `Fulfillment.jsx`, add the reason from data you already have: "B2 is the next open bundle, going to *zone name* (priority 2)". Don't invent distances or times.
- **Done when:** the message names the zone and its priority, and both race outcomes still read correctly.
- **Status (18 Dec 2026):** done in `rerouteReason.js`, `App.jsx`, and `frontend/tests/rerouteReason.test.js`.

#### N01 · "Why not alerted?" for the two wheat farmers

- **Problem:** 8 of 10 farmers are alerted. A judge will ask about the other two, and the answer (their crop is below its damage boundary) shows the engine is selective, not a blanket alarm.
- **Steps:** on the Community Dashboard, list farmers who were screened but not alerted, each with one line: crop, its boundary, how many models met it. Use data the dashboard already returns; if a field is missing, add it in both backends with tests.
- **Done when:** both wheat farmers appear with a reason, labelled "in this replay".
- **Status (18 Dec 2026):** done in `forecast_alerts.py`, `local_api.py`, `run_store.py`, `CommunityDashboard.jsx`, `test_api.py`, and `test_local_api.py`.

#### N02 · Presenter keyboard shortcuts

- **Problem:** during the recording, mouse travel between story steps wastes time and can mis-click.
- **Steps:** in `StoryBar.jsx`, when story mode is on, the → and ← keys go to the next and previous step. Ignore keys while focus is in an input or select. Show a small hint "← → to move".
- **Done when:** the whole story can be driven by keyboard; typing in fields is unaffected.
- **Status (18 Dec 2026):** done in `story.js`, `StoryBar.jsx`, `night.css`, and `frontend/tests/story.test.js`.

#### N03 · Glossary pop-ups for hard terms

- **Problem:** "cost-loss", "model agreement", "effective leaf temperature" and "action window" are unfamiliar to most judges.
- **Steps:** add `glossary.js` with a one-sentence plain definition per term. Wrap the first use of each term in a `<abbr>`-style button that shows the definition on click or focus (not hover only, so it works on phones and keyboards).
- **Done when:** each term has a definition reachable by tap and keyboard; no definition claims accuracy the demo doesn't have.
- **Status (18 Dec 2026):** done in `glossary.js`, `GlossaryTerm.jsx`, `App.jsx`, `ForecastBandChart.jsx`, `night.css`, and `frontend/tests/glossary.test.js`.

#### T6.3 · Schematic zone map

- **Steps:** add schematic `x, y` to zones and collection points in `backend/data/community.demo.json`. Draw them in `ZoneMap.jsx` as SVG, with risk written as text, not colour alone, and arrows for bundles by status. Label it "Schematic, not to scale". Add a fixture check in `backend/tests/test_community.py`.
- **Done when:** readable at 375 px, and no real coordinates are used.

#### T9.2 · `sam build` evidence

- **Steps:** only if the SAM CLI is installed. Run `sam build` in `infra/` (it builds locally and does not deploy or need an AWS account). Save the output to `docs/evidence/sam-build.txt`. Do **not** run `sam deploy`.
- **Done when:** the output is saved and the README links it as "built locally, not deployed".

#### T8.1 · Automated browser test (needs OK)

- **Why it needs OK:** adds `@playwright/test` and downloads a browser.
- **Steps:** turn the H4 checklist into `frontend/e2e/golden.spec.js`. Add an axe accessibility scan of each tab.
- **Done when:** `npx playwright test` passes twice in a row.

### 0.7 New ideas

Each idea fits the project's rules: no invented data, nothing that claims accuracy, works offline.

| ID | Idea | Why it helps | How | Watch out for |
| --- | --- | --- | --- | --- |
| N04 | Coordinator call list, printable | Coordinators may work from paper at night | Print button on Next actions, reusing the night-report print CSS | Show names and zones only, no phone numbers |
| N05 | "Adapt Pehle to your village" guide | Shows how it scales without claiming it already has | `docs/adapt.md`: which JSON files hold farmers, zones, shelters and stock, and what each field means | Say clearly the cutoffs need local review |
| N06 | Download the night log | Accountability: who was alerted, who replied, which bundle went where | Button on the night report that saves the replay's events as JSON or CSV from data already on screen | Synthetic data only; mark the file "simulated" |
| N07 | Large-text mode on the farmer phone | Older users with weak eyesight | Toggle that scales the phone's text to 125%, saved like the Simple toggle | Check nothing overflows at 375 px |
| N08 | Hindi labels for coordinator screens | Local coordinators may prefer Hindi | `labels.js` with English and Hindi strings for dashboard and dispatch, plus a language toggle | Needs a fluent reviewer; mark machine-checked text as draft |
| N09 | Simulated offline queue (I22) | Village networks drop | "Network off" switch queues Done taps; "Sync" sends them with the same request id, so nothing doubles | Label "simulated network" |
| N10 | Neighbour check-in suggestion (I13) | Flagged farmers may have no phone signal | Next actions suggests "a confirmed farmer in the same zone could check on *name*" | Suggestion only; don't share contact details |
| N11 | "What if the cutoff were different?" table | Shows the trade-off behind the 20/35/50% cutoffs | Read-only table: for cutoffs 10–60%, when each action would start, computed from the replay's scores | Say the cutoffs are illustrative; no sliders that look like a calibration tool |

Ideas still rejected, and why: a chatbot or LLM coordinator (can make things up, needs cloud), live weather in the demo (network risk), WhatsApp or SMS sending (consent and cost), a single "preparedness score" (invents a metric), multi-village view (no data).

---

## 1. Baseline verified on 18 December

| Check | Command | Result |
| --- | --- | --- |
| Backend unit tests | `cd backend && python3 -m unittest discover -s tests` | 65 passed |
| Moto integration tests | `backend/.venv/bin/python -m unittest discover -s integration` (from `backend/`) | 27 passed |
| Frontend unit tests | `node --test frontend/tests/*.test.js` | 12 passed |
| Production build | `cd frontend && npx vite build` | OK, 271 KB JS |
| SDK walkthrough | `backend/.venv/bin/python backend/showcase.py` | PASS · PutObject × 3 · GetObject × 9 · TransactWriteItems × 6 |

Browser walkthrough of the default Forecast-driven run:

- At 21:15, Sita taps Done. The dashboard moves from 0/8 to 1/8 alerts confirmed. Ten farmers are screened and two have no alert.
- At 00:00, all seven unanswered alerts show as FLAGGED.
- Racing Isha and Kabir for B1 gives one reservation, one HTTP 409 and a suggested B2. Market hall stock falls from 10 to 5. Twelve blankets remain unmet.
- At 375 px wide, no tab scrolls horizontally. Six controls are shorter than 32 px.
- A local Hindi device voice is available on the test Mac. `audio_url` is always null, so Polly audio is never played.

**Operational note:** demo servers must be restarted after pulling. A server started from an older checkout keeps serving old code. Before recording, check that the **Alerts** selector shows Forecast-driven.

---

## 2. Current-state assessment

### What is genuinely working

- Deterministic decision engine: radiative cooling, per-model exposure for wheat, model band, disagreement flag.
- Per-audience cost-loss decisions (p > C/L), with first-crossing memory and action windows.
- Forecast-driven alert creation, one per farmer per night, with clearing of unanswered alerts.
- Idempotent confirmations, escalation from PENDING to REMINDED to FLAGGED.
- Replay cursor that commits captures and the clock together. Rewinds are read-only previews.
- Conditional DynamoDB transactions for claims, stock and audit history, tested under concurrency (Moto).
- Two backends: the Moto-backed default and the lightweight in-memory API.

### What is simulated

People, the January weather night, alert history, delivery (no SMS, IVR or WhatsApp), identities (header-based sessions), Polly playback, Step Functions execution, and AWS itself (Moto locally). The December Open-Meteo capture is real but warm, and it is not selectable in the UI.

### What is incomplete

- Task 19: real Polly synthesis, S3 reuse and Hindi pronunciation.
- Tasks 28–32: end-to-end tests, hosting, rehearsal, recording and submission.
- Eligibility checks for every team member.
- Mustard threshold is a demo placeholder.

### Fragile or confusing

| Issue | Where | Effect |
| --- | --- | --- |
| Clicking the slider track jumps to the tick under the cursor | `App.jsx` | Live mis-clicks. A test click landed on 22:00. |
| Two backend implementations of the same API | `local_api.py` and `api_service.py` + `run_store.py` | Every feature must be built and tested twice |
| Race winner varies between runs | Claims | The narration cannot assume who wins |
| In-memory state | Both backends | A restart wipes the run |
| Dispatch titled "(SCRIPTED)" | `App.jsx` | Suggests the feature is fake |
| Practice claims work at 00:00 although the volunteer window opens at 03:00 | `Fulfillment` area | Contradicts the timing story (competition review #15) |
| Raw values on screen: `p=0.3333333333333333`, `agra-khandauli-01`, "409 Conflict" | Cost-loss and dispatch screens | Looks unfinished |
| "probabilities.The" missing space | Cost-loss screen | Polish |
| Crop-boundary label overlaps the lines; model_a and model_b colours are similar | `ForecastBandChart.jsx` | Hard to read |
| Brief "Loading replay tick…" and "Data Age: Unavailable" on load | `App.jsx` | Flicker at the start of a recording |
| `App.jsx` is a single 29 KB component with inline styles | `App.jsx` | Changes risk regressions |

### What is not demonstrated well

- The core thesis ("one forecast, three right moments") compared with a naive single alert.
- Where AWS APIs are used at the moment of a click.
- How the night ends: delivery and a summary of outcomes.

### Inventory

| Area | What exists | Files | Status | Quality | Missing pieces / risks | Next action |
| --- | --- | --- | --- | --- | --- | --- |
| Product narrative | "Who needs to act before dawn?" panel | `NightOverview.jsx`, `content/submission.md` | Working | Strong thesis, told only in words | No visual contrast with a naive alert | T1.2 |
| Frontend architecture | React 19, Vite 6, four tabs | `App.jsx` | Working | Monolithic | Regressions as features grow | Split only what new work touches |
| Visual design | Cards and three CSS files | `night.css`, `zones.css`, `community.css` | Working | Plain | Raw numbers, chart overlap | T2.1–T2.3 |
| Mobile | Responsive layout | CSS | Working at 375 px | Good | Small touch targets | T8.2 |
| Farmer experience | Hindi phone card, Done, community nudge | `FarmerPhone.jsx` | Working | Clear, text-heavy | No low-literacy path | T4.1 |
| Hindi | Shared templates, device speech | `hindi.py`, `HindiAudio.jsx` | Device voice only | Good text fallback | Polly unverified; voice varies by device | Test the recording machine; T4.4 needs approval |
| Forecast ingestion | Validation, units, staleness | `ingest_forecast.py`, `forecast.py` | Tested | Solid | — | Keep |
| Risk model | Cooling, exposure, band | `risk_model.py` | Tested | Solid, labelled heuristic | Not calibrated | Disclose |
| Cost-loss | p > C/L per audience and zone | `cost_loss.py`, `cost_loss.demo.json` | Tested | Strong | Demo weights only | Keep; explain |
| Uncertainty | Band, disagreement, leave-one-out panel | `risk_model.py`, `CropEvidence.jsx` | Working | Strong | 00:00 revision not explained | T3.1 |
| Replay clock | Atomic cursor, read-only rewind | `replay.py`, `run_store.py` | Tested | Strong | Slider is easy to mis-hit | T1.1 |
| Data fixtures | Synthetic night, December capture, community | `backend/data/` | Working | Good | Warm night not selectable | T3.3 (optional) |
| API contracts | Routes, roles, examples | `docs/api.md`, `docs/api-examples.json` | Tested | Good | Two implementations | Prefer shared code paths |
| Sessions | Mock role headers and tokens | `local_api.py`, `api_service.py` | Working | Fine for a demo | Must stay on loopback | Keep and disclose |
| Community confirmation | Counts, queue, history | `CommunityDashboard.jsx` | Working | Good | Seven flagged at once reads flat | T5.1 |
| Escalation | Reminder and flag; ASL workflow | `escalation.py`, `infra/escalation_workflow.asl.json` | Tested locally | Good | Step Functions never executed | Disclose; T7.1 |
| Shelter operations | Zone ranking, shortfalls | `ZoneRanking.jsx`, `zoneRanking.js` | Working | Good | No spatial view | T6.3 |
| Volunteer operations | Claims and handoffs | `Fulfillment.jsx`, `fulfillment.py` | Working | Text-heavy | Claims open before the window | T6.1, T6.2 |
| Inventory | Stock, bundles, unmet need | `blanketPlan.js`, `BlanketPlan.jsx` | Tested | Good | — | Keep |
| Atomic claims | Transactions, 409 | `transactions.py`, `lambdas/claim_bundle.py` | Tested | Strong | Winner varies | Narrate the actual winner |
| Audit history | Dispatch events | `fulfillment.py` | Working | Hidden in a collapsed list | No combined lifecycle view | T7.1 |
| AWS architecture | Docs; Moto locally | `docs/architecture.md`, `infra/README.md` | Partial | Honest | Invisible in the UI | T7.2, T7.4 |
| Infrastructure-as-code | SAM template, Makefile | `infra/template.yaml`, `backend/Makefile` | Builds locally | Good | Never deployed | T9.3 needs approval |
| Tests | 65 unit, 27 integration, 12 frontend | `backend/tests`, `backend/integration`, `frontend/tests` | All passing | Strong backend | No browser or accessibility tests | T8.1 |
| Accessibility | `lang`, roles, some live regions | Various | Partial | Medium | Targets, keyboard path, focus | T8.2 |
| Security and privacy | Contact redaction, CORS, fictional data | `api_service.py`, `local_demo.py` | Tested | Good | Mock identities | Keep on loopback |
| Deployment | Local only | `README.md` | Works locally | Good docs | Clean clone not re-run after PR #3 | T9.1 |
| Documentation | Extensive | `docs/`, `content/` | Current | Dense | Script must follow the new flow | T1.3, T10.1 |
| Demo flow | 2:40 script | `content/demo_script.md` | Not rehearsed or recorded | Good outline | Stale servers, slider, voice | T1.1, T10.2 |

### Claims that must not be made

Frost probability. Crops, yield, losses or lives protected. SMS or calls delivered. Deployed on AWS. Polly voice (until verified). Validated with farmers or coordinators. AI-powered.

### Features that should not be added

Real SMS or WhatsApp delivery, a live forecast API during the demo, free-form LLM advice, internet map tiles, real user accounts, invented arrival curves or composite "preparedness scores".

---

## 3. Idea discovery

Ratings: D = demo value, U = user value, T = technical differentiation (H/M/L). Size: S, M or L.

| ID | Idea | User problem | Experience | Approach and files | Size | D/U/T | Risk | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| I01 | Story mode with six beats | Judges lose the thread; the slider is risky | Stepper "1 Advisory → 2 Done → 3 Escalation → 4 Shortage → 5 Race → 6 Dawn". Each beat sets tick, tab, profile and a caption | `story.js`, `StoryBar.jsx`, App state | M | H/M/L | Low | Now |
| I02 | Tick buttons beside the slider | Mis-clicks | Chips for 21:15, 22:00, 00:00, 03:00, 05:00 | `App.jsx` | S | M/M/L | Low | Now, with I01 |
| I03 | Before-dawn timeline | The lifecycle is split across four tabs | Swimlanes for farmer, shelter and volunteer: first crossing, windows, sent, reminded, flagged, claims, deliveries | `Timeline.jsx`; alert timestamps in dashboard rows | M | H/M/M | Low | Now |
| I04 | Dawn night report | "So what happened?" | At 05:00: alerts, confirmations, flags, clears, blankets positioned, unmet need, conflicts resolved, questions for a pilot. Printable | `NightReport.jsx`, print CSS | M | H/M/M | Must not overclaim | Now |
| I05 | Schematic zone map | No spatial sense | SVG with three zones, shelters, points and bundle arrows by status. Labelled "not to scale" | `ZoneMap.jsx`, fixture coordinates | M | H/M/M | Low | Recommended |
| I06 | Forecast revision diff | Model D appears silently at 00:00 | "What changed at 00:00": score before and after per audience, and which decision flipped | `RevisionDiff.jsx` with read-only previews | S–M | M/M/M | Low | Recommended |
| I07 | Cost-loss sandbox | "What would change it?" | Read-only sliders for C and L preview a flip | Frontend math | M | M/L/M | Looks like tuning | Later |
| I08 | Low-literacy farmer card | Advice depends on reading | Frost and clock icons, one large ✓, audio first, full text behind a toggle | `SimpleCard.jsx`, `FarmerPhone.jsx` | M | H/H/L | Icons untested with users | Now |
| I09 | Spoken "हो गया" acknowledgement | Hands-free reply | Speech recognition | Web Speech API | M | M/M/M | Unreliable offline | Reject for the demo |
| I10 | Simulated IVR keypad confirmation | Feature-phone farmers | "1 दबाएँ" keypad calls the same idempotent confirmation | `IvrMock.jsx` | S–M | M/H/L | Must be labelled | Optional |
| I11 | SMS template preview | Real channel limits | Hindi SMS text with Unicode segment count and a DLT note | `SmsPreview.jsx` | S | M/M/M | Low | Optional |
| I12 | Real Polly MP3 | Device voices vary | Cached private S3 audio | `lambdas/voice.py` exists; needs credentials | M | H/H/M | Cost, credentials | Needs approval |
| I13 | Neighbour relay prompt | Flagged farmers are unreachable | "A nearby confirmed farmer can check on Mohan" (anonymised) | Dashboard | S | M/M/L | Privacy wording | Later |
| I14 | Alert-fatigue note | Too many alerts erode trust | One alert per night cap and simulated false-alarm history | `CommunityDashboard.jsx` | S | M/M/L | Low | Optional |
| I15 | Coordinator approval gate | Human in the loop | Plan stays "Awaiting approval" until approved; recorded in audit | Both stores, UI | M | M/M/M | Two-store cost | Optional |
| I16 | Next-best-actions panel (rule-based) | Coordinator overload | Ranked actions, each with a reason and its data | `nextActions.js`, `NextActions.jsx` | M | H/H/M | Low, deterministic | Now |
| I17 | Bedrock coordinator agent | — | Chat assistant | Bedrock | L | H/M/H | Hallucination, cost, credentials | Reject |
| I18 | LLM-rephrased Hindi | Plainer wording | Slot-constrained rewrite | Bedrock | M | M/M/M | Safety | Reject for now |
| I19 | Shelter arrivals curve | When beds run out | Hourly arrivals | Would invent data | M | M/L/L | Fabrication | Reject |
| I20 | Explained reroute | The losing volunteer needs a reason | "B2: next open bundle, North fields priority #2" | `Fulfillment.jsx` | S | M/M/L | Low | Recommended |
| I21 | Verified delivery | The story has no ending | Shelter confirms receipt; bundle becomes Verified | Both stores, UI | M | H/M/M | Two-store cost | Optional |
| I22 | Simulated offline queue | Patchy connectivity | "Network off" queues Done; "Sync" replays with the same request ID | `apiClient.js` | M | H/M/H | Medium | Recommended if time allows |
| I23 | Degraded-mode banners | Failures look like crashes | Backend-down banner with Retry, stale-data badge, audio fallback | `App.jsx`, `apiClient.js` | S | M/M/M | Low | Required |
| I24 | Live AWS SDK trace | Judges cannot see AWS in use | Drawer: "This click: DynamoDB TransactWriteItems (Moto) · TransactionCanceled" | botocore hook in `local_demo.py`, `GET /local/trace`, `AwsTrace.jsx` | M | H/L/H | Low | Now |
| I25 | In-app architecture view | Live vs simulated is unclear | SVG mapping actions to SAM resources with Emulated / Defined / Not deployed badges | `Architecture.jsx`, docs | S | H/L/M | Low | Now |
| I26 | Real SAM deployment | Cloud credibility | Deploy and smoke-test | `infra/` | L | M/L/H | Cost, time | Needs approval; later |
| I27 | Accessibility pass | Keyboard and screen-reader users | Focus order, 44 px targets, live regions, contrast, reduced motion | CSS, App | S–M | M/H/L | Low | Required |
| I28 | Replay-bounded impact panel | Vague impact claims | "In this replay" measures, separate from "what a pilot would measure" | Part of I04 | S | H/M/L | Wording | Now, in I04 |
| I29 | Multi-crop comparison | Why Sita and not Geeta? | Potato, mustard, wheat side by side | `CropCompare.jsx` | S | M/M/M | Low | Optional |
| I30 | Audit review filter | Accountability | Filter events by entity | Part of I03 | S | M/M/M | Low | Fold into I03 |
| I31 | Naive alert vs Pehle | The thesis is invisible | Side by side: "air minimum ≤ 1.5°C → alert everyone at 21:00" against Pehle's 21:00 / 00:00 / 03:00 | `naive_comparison()` in `presentation.py`, `Counterfactual.jsx` | S–M | H/M/M | Label the naive rule as illustrative | Now |
| I32 | Community preparedness score | One number to watch | Composite score | Invents a metric | S | M/L/L | Misleading | Reject |
| I33 | Warm-night scenario | "Does it cry wolf?" | Select the December capture and see zero alerts | New scenario in both stores | M | H/M/M | Two-store cost | Optional |
| I34 | Coordinator printout | Offline coordinators | Printable call list | Print CSS | S | L/M/L | Low | Later |
| I35 | WhatsApp delivery | Reach | — | Business API, consent | L | — | High | Reject |
| I36 | Live Open-Meteo in the demo | "Real data" | — | Network dependency | M | — | High | Reject for the demo |
| I37 | Multi-village scale view | Scale story | — | No data | L | — | Fabrication | Reject |
| I38 | Guided caption overlay for the recording | Video is hard to follow | Large captions tied to story beats, toggled for recording | Part of I01 | S | H/L/L | Low | Now, with I01 |

---

## 4. Prioritisation

### Groups

| Group | Ideas |
| --- | --- |
| A. High impact, low complexity | I02, I20, I23, I25, I28, I38 |
| B. High impact, medium complexity | I01, I03, I04, I05, I06, I08, I16, I22, I24, I31 |
| C. High impact, high complexity | I12 (blocked), I15, I21, I26, I33 |
| D. Interesting but unnecessary | I07, I10, I11, I13, I14, I29, I30, I34 |
| E. Risky or distracting | I09, I18, I36 |
| F. Reject | I17, I19, I32, I35, I37 |

### Scores

Scale 1–5. For Effort and Risk, 5 means easiest or safest.

| ID | User | Judge | Tech | Visibility | Mission | Effort | Risk | Evidence | Long-term | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| I31 Naive vs Pehle | 3 | 5 | 3 | 5 | 5 | 4 | 5 | 5 | 4 | 39 |
| I04 Dawn report | 4 | 5 | 3 | 5 | 5 | 3 | 4 | 4 | 4 | 37 |
| I03 Timeline | 4 | 4 | 3 | 5 | 5 | 3 | 4 | 5 | 4 | 37 |
| I16 Next actions | 5 | 4 | 3 | 4 | 5 | 3 | 4 | 4 | 5 | 37 |
| I01 Story mode | 3 | 5 | 2 | 5 | 4 | 4 | 5 | 5 | 3 | 36 |
| I24 SDK trace | 2 | 5 | 5 | 5 | 3 | 3 | 4 | 5 | 3 | 35 |
| I08 Low-literacy card | 5 | 4 | 2 | 4 | 5 | 3 | 4 | 3 | 5 | 35 |
| I23 Degraded modes | 4 | 3 | 3 | 2 | 4 | 4 | 5 | 5 | 5 | 35 |
| I27 Accessibility | 5 | 3 | 2 | 2 | 5 | 4 | 5 | 4 | 5 | 35 |
| I22 Offline queue | 4 | 4 | 5 | 4 | 4 | 2 | 3 | 4 | 5 | 35 |
| I06 Revision diff | 3 | 3 | 4 | 3 | 4 | 4 | 5 | 5 | 4 | 35 |
| I25 Architecture view | 2 | 4 | 3 | 4 | 3 | 5 | 5 | 5 | 3 | 34 |
| I05 Zone map | 3 | 4 | 3 | 5 | 4 | 3 | 4 | 4 | 4 | 34 |
| I21 Verified delivery | 4 | 4 | 3 | 4 | 5 | 2 | 3 | 4 | 5 | 34 |
| I33 Warm night | 3 | 4 | 3 | 3 | 4 | 2 | 4 | 5 | 4 | 32 |
| I12 Real Polly | 4 | 4 | 4 | 4 | 4 | 3 | 2 | 1 | 5 | 31 |
| I26 SAM deploy | 2 | 4 | 5 | 3 | 3 | 1 | 2 | 2 | 5 | 27 |
| I17 Bedrock agent | 2 | 4 | 4 | 4 | 2 | 1 | 1 | 1 | 3 | 22 |

### Recommendations

| Question | Answer |
| --- | --- |
| Top 10 overall | I31, I01, I04, I03, I16, I24, I08, I25, I23, I27 |
| Best five for the next cycle | I01, I31, I24, I03, I04 |
| Best three live-demo moments | I31 (thesis at a glance), I24 (AWS call appears during the race), I04 (dawn report finale) |
| Most user-centred | I08 low-literacy card |
| Strongest technical / cloud | I24 SDK trace (runner-up I22) |
| Strongest "AI" | I16, deterministic and rules-based. Present it as rules, not AI. |
| Strongest visualisation | I03 timeline |
| Strongest accessibility | I08 with I27 |
| Strongest trust and safety | I31 with honesty badges; I15 if time allows |
| Impressive but rejected | I17 Bedrock coordinator agent |
| Smallest winning set | T0.1, T1.1, T1.2, T2.1, T7.2, T7.3, T8.3, T9.1, T10.x |
| Ambitious version | Smallest set plus I03, I16, I08, I05, I22, I21, and Polly and SAM deployment if approved |

---

## 5. Product direction

| | D1 · Before-Dawn Command Centre (recommended) | D2 · Kisan Voice | D3 · Pehle on AWS |
| --- | --- | --- | --- |
| Positioning | One forecast, three right moments, and a record of what happened by dawn | Hindi, voice-first advisory for low-literacy farmers | A serverless cold-night pipeline running in the cloud |
| Target users | Coordinator, farmer, shelter, volunteer | Farmers | Operators |
| Core experience | Story mode → naive vs Pehle → Hindi advisory → Done → escalation → shortage → race → dawn report | Audio-first card, IVR, offline queue, SMS preview | Deployed SAM stack, Polly, Step Functions |
| Differentiators | Counterfactual, timeline, SDK trace, next-best-actions | Empathy and channel realism | Real cloud execution |
| Why it could win | Covers all five judging areas and makes the thesis visible | Strong "who benefits" | Strong AWS usage |
| Main risks | Scope against 2.5 days | Polly unverified; thin AWS and community story | Credentials, cost, deadline. Organisers state no advantage for paid deployment. |
| Scope | 25–30 hours | About 15 hours | 15–25 hours plus account work |

**Recommendation:** D1, borrowing I08 from D2 and I24 from D3. It strengthens the full story: forecast uncertainty → audience-specific decision → Hindi advisory → confirmation → community visibility → resource preparation → volunteer coordination → recorded delivery before dawn.

---

## 6. Hackathon evaluation

Scores are an internal estimate, not an official judgement.

| Criterion | Now | After D1 | Reason |
| --- | ---: | ---: | --- |
| Problem clarity | 7 | 9 | The thesis is stated; I31 shows it |
| User empathy | 6 | 8 | Hindi and confirmation exist; I08 reaches low-literacy users |
| Novelty | 7 | 8 | Per-audience timing is unusual; the counterfactual makes it obvious |
| Usefulness | 6 | 7 | Bounded by simulated data |
| Technical depth | 8 | 9 | Transactions, replay clock and timing are already deep |
| AWS usage | 6 | 8 | Boto3 on Moto works but is invisible; the trace shows it. 9 if deployed. |
| Explainability | 8 | 9 | Evidence panel exists; add revision diff and reasons per action |
| Reliability | 6 | 8 | Stale servers, slider and two stores; bookmarks and clean-clone check address most |
| Visual polish | 5 | 8 | Raw floats, text walls, chart overlap |
| Demo impact | 6 | 9 | Story mode, counterfactual, trace and dawn report |
| Accessibility | 5 | 7 | Text fallback exists; targets and keyboard path missing |
| Trust and safety | 8 | 9 | Already very honest labelling |
| Scalability | 5 | 6 | Credible SAM design, no scale evidence |
| Submission readiness | 4 | 9 | No video yet; eligibility pending |

- **Judges will remember:** three different times from one forecast, the two-volunteer race, Sita's Hindi phone.
- **Judges may misunderstand:** "33%" as a frost probability; "flagged" as a call having been placed.
- **Judges may question:** where AWS runs, who chose C and L, whether this reaches feature phones.
- **Missing evidence:** user feedback, real Polly output, any cloud execution.
- **Careful wording:** "screening score" or "model agreement", not probability. "In-app alert", not SMS. "Emulated AWS", not deployed.
- **Show instead of tell:** naive vs Pehle timing, the AWS call appearing, the dawn totals.

---

## 7. Task plan by phase

Legend: **R** required · **Rec** recommended · **Opt** optional. ∥ = can run in parallel with other tasks. Effort in focused hours.

Every task follows the same rules:

- Do not change thresholds, weights or forecast fixtures.
- Features that touch API responses must work in both backends (`local_api.py` and `run_store.py`), or be explicitly Moto-only with a lite-mode message.
- Each task ends with the full test suites and the production build passing.

### Phase 0 · Baseline, backup and safety

#### T0.1 Restart demo servers from the merged code · R · S · 0.5 h

- **Problem:** servers started before a pull keep serving old code.
- **Objective:** the running demo matches `main`.
- **User story:** as the presenter, I see the same app that judges will clone.
- **Steps:** stop the old `local_demo.py` and Vite processes. Start `backend/.venv/bin/python backend/local_demo.py` and `npm run dev` from `frontend`. Confirm the Alerts selector shows Forecast-driven.
- **Files / API / data:** none.
- **Tests:** full suites (see [baseline](#1-baseline-verified-on-18-december)).
- **Acceptance:** after Done, the dashboard shows 1/8.
- **Rollback:** not needed.

#### T0.2 Baseline tag and evidence capture · R · S · 1 h · ∥

- **Objective:** a fallback if later work breaks the demo.
- **Steps:** tag `demo-baseline-2026-12-18`. Save screenshots of four tabs at 21:15, 00:00, 03:00 and 05:00 into `docs/evidence/`. Save test and showcase output as text.
- **Acceptance:** screenshot set exists and is linked from this plan.
- **Status (18 Dec 2026):** done. Captures and check output are in [docs/evidence](evidence/README.md). The tag is local until pushed.
- **Rollback:** delete the tag.

#### T0.3 Working branch · R · S · 0.1 h

- **Steps:** create `demo/before-dawn` from `main`. One pull request per phase, or per task if teammates work in parallel.

### Phase 1 · Product narrative and demo flow

#### T1.1 Story mode with bookmarks and captions (I01, I02, I38) · R · M · 4 h

- **Problem:** the free slider is easy to mis-hit and judges lose the thread.
- **Objective:** a presenter can show every beat with Next and Back.
- **User story:** as a presenter, each click shows exactly the right tab, time, profile and caption.
- **Steps:**
  1. Add `frontend/src/story.js` with six beats: `{ id, title, tick, tab, farmerId, role, caption }`.
  2. Add `StoryBar.jsx` with Back, Next and numbered beats. Show it with `?story=1` or a header toggle.
  3. Add tick chips beside the slider (21:15, 22:00, 00:00, 03:00, 05:00).
  4. Beats only navigate. They never submit writes, so re-entering a beat is safe.
  5. Large caption strip for recording, toggled off by default.
- **API / data / backend:** none.
- **Tests:** `frontend/tests/story.test.js`: every beat refers to a valid tick, tab and farmer profile, and IDs are unique.
- **Acceptance:** all six beats reachable by keyboard. No console errors. Works at 375 px.
- **Definition of done:** merged, demo script updated (T1.3).
- **Dependencies:** T0.1. **Demo impact:** high. **Risk:** low.
- **Fallback:** normal tabs and slider stay available.

#### T1.2 Naive alert vs Pehle comparison (I31) · R · M · 3 h · ∥

- **Problem:** the core idea is only spoken.
- **Objective:** show that a single-threshold rule alerts everyone at 21:00 while Pehle times each action.
- **User story:** as a judge, I see at a glance why audience-specific timing matters.
- **Steps:**
  1. In `backend/src/pehle_engine/presentation.py`, add `naive_comparison(history_or_result)`. Rule: if any model's 2 m air minimum is at or below the zone threshold, every audience is alerted at the first capture that meets it.
  2. Add a `comparison` field to `decision_view`. This reaches both backends because both use `decision_view`.
  3. Add `frontend/src/Counterfactual.jsx`: two rows of markers (naive versus Pehle), labelled "Illustrative single-threshold rule".
- **API change:** decisions response gains `comparison: { naive: [{audience, time}], pehle: [{audience, first_crossing}] }`.
- **Tests:** unit tests in `backend/tests/test_decision_engine.py` (deterministic output; January night alerts all three at the first capture under the naive rule; December capture alerts none). API tests in `test_api.py` and `integration/test_local_api.py` check the field exists. Update `docs/api-examples.json` if `test_api_examples.py` requires it.
- **Acceptance:** visible on story beat 1. The naive rule is never described as a real alerting system.
- **Fallback:** hide the component; the field is additive.

#### T1.3 Rewrite demo script and captions · R · S · 1.5 h

- **Files:** `content/demo_script.md`.
- **Steps:** follow [section 9](#9-demo-plan). Add fallback lines for no audio, a backend restart and a different race winner.
- **Acceptance:** timed reading comes in under 2:50.

### Phase 2 · Visual and UX polish

#### T2.1 Formatting and wording pass · R · S · 2 h · ∥

- **Problem:** raw values and internal labels make the app look unfinished.
- **Steps:**
  - Show scores as percentages with one decimal (`33.3%`) instead of raw floats.
  - Show zone names instead of `agra-khandauli-0X` in the bundle register.
  - Replace "409 Conflict" with "Kabir missed B1. Isha reserved it first. Suggested: B2."
  - Fix the "probabilities.The" spacing.
  - Rename "(SCRIPTED)" to "Practice claims".
  - Label the 00:00 tick "00:00 · fourth model arrives".
  - Avoid the "Loading replay tick…" and "Data Age: Unavailable" flash by showing a skeleton until the first load completes.
- **Files:** `App.jsx`, `Fulfillment.jsx`, `NightOverview.jsx`.
- **Tests:** production build; existing frontend tests; manual check of each tab.
- **Acceptance:** no raw float, zone ID or HTTP status code is visible to users.

#### T2.2 Chart legibility · Rec · S · 1.5 h · ∥

- **Steps:** use distinct colours and dash patterns per model, move threshold labels into a right margin, check contrast in both colour schemes.
- **Files:** `ForecastBandChart.jsx`.
- **Acceptance:** labels do not overlap lines at 375 px or 1280 px.

#### T2.3 Visual system · Rec · M · 3 h

- **Steps:** add `frontend/src/theme.css` with colour, spacing and radius tokens. Shared card, badge and button classes. A darker "before dawn" header. Replace inline styles only in components already being edited.
- **Acceptance:** consistent cards across all tabs; no layout shift; no horizontal scroll.
- **Fallback:** revert `theme.css`.

### Phase 3 · Forecast, risk and uncertainty explainability

#### T3.1 Revision diff at 00:00 and 03:00 (I06) · Rec · S–M · 2.5 h

- **Problem:** the fourth model and the 03:00 revision change scores without explanation.
- **Steps:** fetch read-only decisions for the previous capture (the preview path already exists). Show score before and after for each audience and highlight any decision that flipped.
- **Files:** new `RevisionDiff.jsx`, `revisionDiff.js`.
- **Tests:** `frontend/tests/revisionDiff.test.js` with fixture JSON.
- **Acceptance:** at 00:00 the panel names the new model and the shelter crossing.

#### T3.2 Multi-crop comparison (I29) · Opt · S · 1.5 h

- **Steps:** three columns for potato, mustard and wheat: rule, models meeting it, decision.
- **Files:** new `CropCompare.jsx`.

#### T3.3 Warm-night scenario (I33) · Opt · M · 3 h

- **Steps:** add a `december.capture` scenario using `khandauli.forecast.json` in both backends and the selector.
- **Tests:** zero alerts in both API suites.
- **Note:** the cheaper option is to show the existing `showcase.py` output, which already proves zero triggers.

### Phase 4 · Farmer Hindi and low-literacy experience

#### T4.1 Low-literacy farmer card (I08) · Rec · M · 3 h

- **User story:** as a farmer who reads little, I can understand "frost risk tonight, act before 03:00" from icons and audio.
- **Steps:** add a "सरल / Simple" toggle on the phone. Inline SVG icons (no network). Deadline as a clock face. Audio button first. One large ✓ button. Full text behind "पूरा संदेश".
- **Files:** new `SimpleCard.jsx`; `FarmerPhone.jsx`.
- **Tests:** production build; manual check at 375 px; text fallback when no voice.
- **Disclosure:** "Icons have not been tested with farmers."

#### T4.2 Simulated IVR keypad (I10) · Opt · S–M · 2 h

- Uses the existing confirmation endpoint. Labelled "Simulated phone keypad".

#### T4.3 SMS template preview (I11) · Opt · S · 1 h

- Shows the Hindi message, Unicode segment count and a DLT registration note.
- **Status (18 Dec 2026):** done in `SmsPreview.jsx`, `smsPreview.js`, `FarmerPhone.jsx`, and `frontend/tests/smsPreview.test.js`.

#### T4.4 Real Polly synthesis (task 19) · Opt · blocked

- Needs AWS credentials, may consume credits, and needs approval. If approved: run `VoiceFunction` presets, confirm S3 cache reuse, listen for times and temperatures, record pronunciation fixes. Do not commit MP3 files.

### Phase 5 · Community confirmation and escalation

#### T5.1 Next-best-actions panel (I16) · Rec · M · 3 h

- **Problem:** seven flagged farmers appear at once with no guidance.
- **Objective:** a ranked, explained action list for the coordinator.
- **Steps:** add `frontend/src/nextActions.js`, a pure function of dashboard, zones and plan. Rules: flagged farmers ordered by zone vulnerability, then send time; an action for unmet blankets; an action to approve or review the pickup plan. Each item cites its data. Render in `NextActions.jsx` on the dashboard.
- **Tests:** `frontend/tests/nextActions.test.js`: ordering, unmet-need action, empty state.
- **Acceptance:** every item shows its reason. No LLM. Not described as AI.

#### T5.2 Alert-fatigue note (I14) · Opt · S · 1 h

- One alert per farmer per night, with simulated false-alarm history shown nearby.

### Phase 6 · Shelter, inventory and volunteer fulfilment

#### T6.1 Gate volunteer claims to the pickup window · Rec · S · 2 h

- **Problem:** claims work at 00:00 although the volunteer window opens at 03:00 (competition review #15).
- **Steps:** before the volunteer decision is OPEN, show "Pickup window opens 03:00" and disable claim buttons. Keep an explicit "Practice claim" toggle for testing.
- **Files:** `App.jsx`, `Fulfillment.jsx`. UI only; backend unchanged.
- **Acceptance:** at 00:00 claims are disabled unless practice is on; at 03:00 they work.

#### T6.2 Explained reroute (I20) · Rec · S · 1 h

- Show why the suggested bundle was offered: availability, destination zone priority.

#### T6.3 Schematic zone map (I05) · Rec · M · 4 h · ∥

- **Steps:** add schematic `x, y` to zones and collection points in `backend/data/community.demo.json`, labelled schematic. Build `ZoneMap.jsx` in SVG with risk labels in text (not colour alone) and bundle arrows by status.
- **Tests:** fixture assertion in `backend/tests/test_community.py`.
- **Acceptance:** labelled "Schematic, not to scale"; readable at 375 px.

#### T6.4 Verified delivery (I21) · Opt · M · 3 h

- Shelter confirms receipt; bundle becomes Verified; audit entry added. Needs both backends and tests in both suites.

#### T6.5 Coordinator approval gate (I15) · Opt · M · 3 h

- Plan stays "Awaiting approval" until the coordinator approves; recorded in audit. Needs both backends.

### Phase 7 · Differentiating features

#### T7.1 Before-dawn timeline (I03) · Rec · M · 4 h

- **Steps:**
  1. Add `send_time`, `reminded_at`, `notified_at` and `confirmed_at` to dashboard rows in `local_api.py` and `run_store.py`.
  2. Build `Timeline.jsx`: one lane per audience from 21:00 to 05:00, with first crossings, windows, alert events and dispatch events.
- **API change:** additive fields on dashboard rows. Update `docs/api.md`.
- **Tests:** both API suites assert the new fields; `frontend/tests/timeline.test.js` for lane building.
- **Acceptance:** shows the full night at 05:00 with no overlapping labels.

#### T7.2 Live AWS SDK trace (I24) · R · M · 4 h

- **Problem:** judges cannot see where the AWS SDK is used.
- **Steps:**
  1. In `local_demo.py`, register `after-call.*.*` on the S3 and DynamoDB clients (as `showcase.py` already does with `before-call`). Keep a ring buffer of 50 entries: service, operation, outcome, error code, timestamp.
  2. Add `GET /local/trace?since=<seq>`.
  3. Add `AwsTrace.jsx`, a drawer that highlights calls made by the last action. In lite mode show "Trace available in the Moto mode only".
- **Privacy:** never store item payloads, keys beyond entity type, or contact fields.
- **Tests:** in `backend/integration/test_local_api.py`, a successful claim records `TransactWriteItems`; a conflicting claim records `TransactionCanceledException`; trace entries contain no item data.
- **Acceptance:** during the race, the drawer shows one success and one cancelled transaction.

#### T7.3 Dawn night report (I04, I28) · R · M · 3 h

- **Steps:** build `NightReport.jsx` from existing endpoints at 05:00. Two sections: "Measured in this replay" (alerts, confirmations, flags, clears, blankets positioned, unmet need, conflicts resolved) and "What a pilot would measure". Print stylesheet.
- **Tests:** `frontend/tests/nightReport.test.js` with fixture JSON for totals.
- **Acceptance:** every number matches the dashboard and dispatch screens. Every figure is labelled simulated.
- **Status (18 Dec 2026):** done as `DawnReport.jsx` and `dawnReport.js`, with recorded figures, pilot questions and a print layout. Cleared alerts and resolved conflicts are not counted: cleared alerts are dropped from `alert_events`, and a 409 conflict writes no audit event to count.

#### T7.4 Architecture view (I25) · R · S · 2 h · ∥

- **Steps:** in-app "How it runs" SVG. Each action maps to its SAM resource with a badge: Emulated with Moto, Defined in SAM, Not deployed. Mirror it in `docs/architecture.md`.
- **Acceptance:** nothing is labelled live unless verified.

### Phase 8 · Accessibility, reliability and browser testing

#### T8.1 Playwright golden path · Rec · M · 3 h

- **Needs approval:** adds `@playwright/test` and downloads Chromium.
- **Spec:** `frontend/e2e/golden.spec.js`: start a forecast run → Done → 1/8 → 00:00 shows seven flagged → 03:00 race gives one success and one 409 → stock 5 → 05:00 report totals.
- **Fallback without the dependency:** a manual checklist in `docs/verification-checklist.md`.

#### T8.2 Accessibility pass (I27) · R · S–M · 2 h

- 44 px touch targets, visible focus, live regions for toasts, keyboard order through story beats, `prefers-reduced-motion`, `lang="hi"` on all Hindi text. Run an axe audit if T8.1 is approved.

#### T8.3 Degraded modes (I23) · R · S · 2 h

- Banner with Retry when the backend is unreachable, stale-data badge from `age_minutes`, confirm the audio-unavailable fallback.
- **Test:** stop the API mid-run; the app shows the banner, not a blank page.

#### T8.4 Determinism check · R · S · 1 h

- Run the golden path twice. Everything except the race winner must match.

### Phase 9 · Deployment and operational readiness

#### T9.1 One-command local demo and clean-clone test · R · S · 1.5 h

- Add `scripts/demo.sh`: create the venv if missing, install, start both servers, print the URL.
- Test from a fresh `git clone` into an empty folder. Record the result in `README.md`.

#### T9.2 SAM build evidence · Rec · S · 1 h

- Run `sam build` locally if the SAM CLI is installed. Screenshot. No deployment.

#### T9.3 Real deployment · Opt · L · needs approval

- Account, credits, billing alerts and teardown plan first (see [verification checklist](verification-checklist.md)).

### Phase 10 · Submission materials and demo freeze

#### T10.1 Documentation refresh · R · S · 2 h

- Update `README.md`, `docs/architecture.md`, `content/submission.md`, `docs/competition-review.md`, `docs/project-tasks.md` and the limitations section. Every new feature gets its simulated/real label.

#### T10.2 Feature freeze, rehearsal and recording · R · 4 h

- Freeze at Sunday 12:00 IST. Two timed rehearsals. Record the main take and a backup take. Check captions and Hindi audio on the recording machine.

#### T10.3 Submission · R · 1 h

- Check the repository is public and opens while signed out. Video plays and is under three minutes. Write-up matches the video. Every team member's check-in and student verification is confirmed. Save the submission receipt.

---

## 8. File change map

### Frontend

| Type | Files |
| --- | --- |
| Modify | `App.jsx`, `FarmerPhone.jsx`, `Fulfillment.jsx`, `ForecastBandChart.jsx`, `CommunityDashboard.jsx`, `NightOverview.jsx`, `apiClient.js`, `night.css` |
| New | `story.js`, `StoryBar.jsx`, `Counterfactual.jsx`, `Timeline.jsx`, `AwsTrace.jsx`, `NightReport.jsx`, `Architecture.jsx`, `nextActions.js`, `NextActions.jsx`, `SimpleCard.jsx`, `RevisionDiff.jsx`, `revisionDiff.js`, `ZoneMap.jsx`, `theme.css` |
| Split | Replay header and cost-loss screen out of `App.jsx`, only where a task touches them |
| Tests | `story`, `nextActions`, `nightReport`, `revisionDiff`, `timeline` (node:test). Optional `e2e/golden.spec.js` |

### Backend

| Type | Files |
| --- | --- |
| Modify | `presentation.py` (comparison), `local_api.py` and `run_store.py` (dashboard timestamps), `local_demo.py` (trace hook and route) |
| New endpoint | `GET /local/trace` (Moto mode only) |
| Validation | Trace query parameter `since` must be a non-negative integer |

### Data

Optional schematic coordinates in `community.demo.json`. No new thresholds, weights or forecasts.

### Testing

New tests listed per task. Existing suites must stay green.

### Infrastructure

No changes unless T9.3 is approved. The trace endpoint is local only and is not added to the SAM template.

### Documentation

`README.md`, `docs/architecture.md`, `docs/api.md`, `content/demo_script.md`, `content/submission.md`, `docs/competition-review.md`, `docs/project-tasks.md`, `docs/verification-checklist.md`.

### Leave unchanged unless absolutely necessary

`risk_model.py`, `cost_loss.py`, `timing.py`, `transactions.py`, `fulfillment.py`, `escalation.py`, `forecast_alerts.py`, `crops.json` thresholds, `cost_loss.demo.json`, forecast fixtures, `infra/template.yaml`, `infra/escalation_workflow.asl.json`.

---

## 9. Demo plan

### Ideal live demo · 2:50

Start a fresh Forecast-driven run with story mode on, browser zoom at 125%, captions on and the trace drawer closed.

| Time | Beat and screen | Presenter says | Judge sees | Why it matters |
| --- | --- | --- | --- | --- |
| 0:00–0:15 | Title, beat 1 at 21:15 | "On a frost night, a farmer, a shelter and volunteers need different lead times. One alarm at 9 pm fits none of them." | Overview cards | The problem |
| 0:15–0:40 | Naive vs Pehle panel | "A single-threshold rule alerts everyone at 21:00. Pehle weighs each action's cost against the loss it avoids: farmer at 21:00, shelter at midnight, volunteers at 03:00. These are model-agreement scores, not probabilities." | Two timelines | The core idea |
| 0:40–1:05 | Beat 2: Sita's phone | Play the Hindi audio, labelled device voice. Show the simple card. Tap Done. "This is an acknowledgment. It is not proof the crop was protected." | 1/8 confirmed | Who benefits; Hindi |
| 1:05–1:25 | Beat 3 at 00:00: escalation and next actions | "Seven farmers have not replied after a reminder. Pehle ranks who to call first and shows why." | Flagged queue with reasons | Follow-up |
| 1:25–1:45 | Beat 4: shortage | "Shelters need 27 blankets. Stock covers 15. Twelve are still missing, and that gap stays visible." | Map or plan, "12 still needed" | Honest impact |
| 1:45–2:15 | Beat 5 at 03:00: race with trace drawer open | "Isha and Kabir both reserve B1. One DynamoDB transaction commits it. That's Boto3 against Moto, locally. The other volunteer is told B1 is taken and offered B2." | One TransactWriteItems; 409 conflict message; stock 10 → 5. (Corrected 18 Dec: the second request is refused before writing, so no cancelled transaction appears on screen.) | AWS usage; working feature |
| 2:15–2:35 | Beat 6 at 05:00: dawn report, architecture view | "By dawn: eight alerts, the confirmations, 15 of 27 blankets positioned. All simulated. The SAM template defines the same functions for the cloud. It is not deployed." | Report and badges | Outcome; honesty |
| 2:35–2:50 | Close | "Next we'd test the advisory with Hindi-speaking growers and the allocation rules with shelter coordinators." | Limits card | Next step |

Recovery during the live demo:

- Story mode can jump to any beat.
- If the race winner differs, narrate the actual winner.
- If audio fails, point to the Hindi text and say device voice is unavailable.
- If the backend restarts, press Reset and jump to the beat with story mode.

Backup assets: beat screenshots (T0.2), `showcase.py` terminal output, and a full pre-recorded take.

### Safe fallback demo

Use when the backend or audio fails.

1. Play the backup recording, or step through beat screenshots with the same narration.
2. Run `backend/.venv/bin/python backend/showcase.py` live in a terminal as the AWS SDK proof. It needs no browser.
3. Show the Hindi text from `content/hindi_templates.md` and say audio was unavailable.

---

## 10. Verification plan

| Category | What to test | Why | Where | Expected result |
| --- | --- | --- | --- | --- |
| Engine units | Cooling, exposure, band, disagreement | Core correctness | `backend/tests/test_hourly_risk.py`, `test_uncertainty.py` | Pass |
| Cost-loss boundaries | Below, equal and above C/L; invalid inputs | The decision rule | `test_cost_loss.py` | Equality does not alert |
| Ingestion and stale data | Missing hours, units, old snapshots | Trust | `test_ingestion.py` | Evaluation stops when data is unusable |
| Replay determinism | Same inputs, same outputs; retries | Demo stability | `integration/test_clock.py`, `test_replay_timing.py` | Identical results |
| Scrubbing | Forward commits; backward is read-only | Integrity | `integration/test_clock.py` | Cursor and alerts unchanged on rewind |
| API validation and roles | Bad input, wrong role, redaction | Security | `test_api.py`, `integration/test_local_api.py` | 4xx where expected; no contact data in views or logs |
| Confirmation idempotency | Repeated Done | Safe repeated taps | Both API suites | Same timestamp returned |
| Escalation timing | Reminder at +1 h, flag at +3 h, clearing | Story accuracy | `test_escalation.py`, `integration/test_clock.py` | Correct timestamps |
| Concurrent claims | Two volunteers on one bundle | Claim integrity | `integration/test_dynamodb.py` | One winner, one stock deduction |
| Inventory and dispatch | Donate → claim → pick up → deliver; stale revision | Audit trail | `test_api.py` | 409 on stale revision |
| New features | Comparison, trace, timestamps, next actions, report, story | No regressions | Tests named in section 7 | Pass |
| Audio failure | No voice; speech error | Recording risk | Manual; Playwright with mocked speech | Text fallback shown |
| Browser errors and retry | Backend stopped mid-run | Live risk | T8.3 manual | Banner with Retry |
| Offline (if I22 is built) | Queue and sync | Connectivity claim | Playwright | One confirmation after sync |
| Mobile layout | 320, 375, 768 px | Phone users | Playwright or manual | No horizontal scroll; targets at least 44 px |
| Keyboard and screen reader | Story beats, Done, claims | Accessibility | Manual; axe | Complete keyboard path; status announced |
| Hindi rendering | Devanagari glyphs, `lang` | Legibility | Manual on the recording machine | Correct rendering |
| Visual regression | Each story beat | Freeze safety | Playwright screenshots | Stable after freeze |
| End-to-end | Golden path | The demo itself | `frontend/e2e/golden.spec.js` | Passes twice in a row |
| Production build | `npm ci` and `vite build` | Judges reproducing it | T9.1 | Succeeds from a clean clone |
| Deployment smoke | Only if T9.3 approved | Cloud claim | Manual | Documented, or not claimed |
| Reset and teardown | New run ID; servers stop cleanly | State hygiene | Manual; `integration/test_local_demo.py` | Clean new run |

---

## 11. Safety and product integrity

| Topic | Position |
| --- | --- |
| Simulated data | People, January weather, alert history, deliveries, identities, AWS (Moto), cost and loss weights |
| Unsupported assumptions | Cooling formula, 1.5°C zone cutoff, mustard 1°C placeholder, arrival estimates |
| Agronomic limits | Screening rules only. Air temperature at 2 m is not plant temperature. Advice says to check local extension guidance. |
| Forecast limits | Model spread is not a confidence interval. Scores are model agreement, not probabilities. |
| AI | None used. The next-actions panel is rule-based and must be described that way. |
| Audio and language | Device voices vary. Polly pronunciation unverified. Icons untested with users. |
| Privacy | Fictional people only. Contact fields redacted. Trace stores no item data. |
| Security | Mock identities stay on loopback. No credentials in the repository. |
| False alerts | Show the simulated false-alarm history. The warm-night capture produces zero triggers. |
| Alert fatigue | At most one alert per farmer per night. |
| Human approval | The coordinator acts on flags and reassignments. Optional approval gate (T6.5). |
| Always labelled demo-only | Scores, outcomes, the dawn report, the schematic map, the naive rule |
| Never in the pitch | Frost probability; crops, yield or lives saved; SMS delivered; deployed on AWS; Polly audio unless verified; validated with farmers |

---

## 12. Schedule, freeze and submission

| When (IST) | Work |
| --- | --- |
| Fri 18 Dec | T0.1–T0.3, T1.1, T1.2, T2.1 |
| Sat 19 Dec morning | T7.2, T7.3, T2.2 |
| Sat 19 Dec afternoon | T7.1, T5.1, T4.1, T7.4 |
| Sat 19 Dec evening | T8.2, T8.3, T8.4, T9.1; optional T6.1–T6.3 |
| Sun 20 Dec 12:00 | **Feature freeze.** Only bug fixes after this point. |
| Sun 20 Dec 12:00–13:00 | T1.3, T10.1 |
| Sun 20 Dec 13:00–17:00 | T10.2 rehearsal and recording, plus backup take |
| Sun 20 Dec by 22:00 | T10.3 submission |

### Recommended implementation order

T0.1 → T0.2 → T0.3 → T1.1 → T1.2 → T2.1 → T7.2 → T7.3 → T7.1 → T5.1 → T4.1 → T7.4 → T8.2 → T8.3 → T8.4 → T9.1 → T1.3 → T10.1 → T10.2 → T10.3

### Can be skipped

I07, I10, I11, I14, I29, T3.3, T6.4, T6.5, T9.3.

### Dangerous to attempt late

Real AWS deployment, Polly synthesis, new scenarios across both backends, a large `App.jsx` refactor, any change to engine thresholds, adding Playwright after the freeze.

### Ready-to-submit checklist

- [ ] Merged commit tagged for submission.
- [ ] Fresh clone runs with the documented commands.
- [ ] Backend unit, Moto integration and frontend tests all pass.
- [ ] Golden path passes twice in a row.
- [ ] Video is under three minutes and plays while signed out.
- [ ] Repository is public and readable while signed out.
- [ ] Write-up matches what the video shows.
- [ ] Limitations and simulated elements are stated.
- [ ] Every team member's check-in and AWS Builder Center student verification is confirmed.
- [ ] Submission receipt saved.

---

## 13. Decisions needing approval

| Decision | Why it needs approval |
| --- | --- |
| Scope option (below) | Sets which tasks are built |
| Branch `demo/before-dawn` and tag `demo-baseline-2026-12-18` | Repository history |
| Adding `@playwright/test` and downloading Chromium | New dependency and download |
| Any AWS use: Polly synthesis, SAM deployment | Credentials and possible cost |
| Parallel work split across teammates | T2.2, T6.3 and T7.4 can run alongside the main path |
| Recording machine and Hindi voice | Determines whether audio can be shown |

### Scope options

| Option | Includes |
| --- | --- |
| A · Hackathon-critical only | T0.x, T1.1, T1.2, T1.3, T2.1, T7.2, T7.3, T8.3, T9.1, T10.x |
| B · Full ambitious roadmap | Everything in section 7, including optional tasks and approved AWS work |
| C · UX and demo polish first | Option A plus T2.2, T2.3, T7.1, T7.4, T5.1, T4.1, T8.2 |
| D · Technical / AWS differentiation first | Option A plus T7.1, T3.1, I22 offline queue, T9.2, and T4.4 / T9.3 if approved |
| E · Farmer and Hindi experience first | Option A plus T4.1, T4.2, T4.3, T8.2, and T4.4 if approved |

**Recommendation:** Option C. It covers the recording, usability and AWS-visibility judging areas with low risk in the time left. If the schedule slips, fall back to Option A.

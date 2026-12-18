# Pehle: next-phase implementation plan

**Status:** Scope A implemented and deployed to Sydney. See [Field plan](field-plan.md) for the shipped inputs and examples. The estimates below describe the original plan.
**Written:** Fri 18 Dec 2026, against `main` at `235aa19` (Night Desk UI merged from PR #7).
**Inputs:** three implementation guides (Multi-Field Triage Optimizer, Hyperlocal Frost Window & Fuel Scheduler, Post-Freeze Salvage & Claim Packager), checked against the code, data and tests on `main`.
**Deadline context:** feature freeze Sun 20 Dec 2026, 12:00 IST. Submission 22:00 IST the same day. About 40 wall-clock hours are left at the time of writing, shared by three people.

> Every number in this plan that is not taken from the current repo is a **demo placeholder** unless it says otherwise. Pehle's scores are model agreement, not frost probability. Nothing here is validated with farmers, agronomists or insurers.

---

## Contents

1. Executive summary
2. Existing-system compatibility analysis
3. Idea refinement
4. Unified product workflow
5. Feature-by-feature requirements
6. Detailed task breakdown (Phases 0–8)
7. Multi-Field Triage Optimizer plan
8. Hyperlocal Frost Window and Fuel Scheduler plan
9. Post-Freeze Salvage and Claim Packager plan
10. Frontend experience
11. Backend and API plan
12. Data models
13. Testing strategy
14. Hackathon demo plan
15. Scope options (A / B / C)
16. Risks and decisions
17. Final implementation order

---

## 1. Executive summary

Today Pehle answers one question per audience: *should this person act tonight?* It does this with a cost-loss cutoff on a model-agreement score. Three captures (21:00, 00:00, 03:00) drive a deterministic replay. The output is a farmer alert with a Done loop, a coordinator view, and a volunteer blanket race backed by a conditional DynamoDB write.

The three guides each propose a next layer:

| Guide | Question it answers | Verdict |
|---|---|---|
| **Hyperlocal Frost Window & Fuel Scheduler** | *When* does each field cross its crop's threshold tonight, and what is the shortest protective run? | **Build the core.** It fits the replay clock and the existing hourly risk model, and it produces the hours the optimizer needs. |
| **Multi-Field Triage Optimizer** | With the crew and pump hours available, *which* field gets *which* action first? | **Build the core.** It is a small, exact, testable solver. It is the strongest new technical depth. |
| **Post-Freeze Salvage & Claim Packager** | After the freeze, what is the damage, and what evidence should the farmer keep? | **Do not build for the hackathon beyond an optional thin slice.** Insurance coverage and claim rules are unverified. The guide itself recommends a thin slice or a roadmap slide. |

**The one recommended addition (Scope A):** a single new pipeline, *forecast → field temperature → frost window → run hours → triage plan*. It is shown on one new screen, **Field plan**, that follows the replay clock. Each field gets its own frost window, run schedule and assigned action. It sits beside the existing farmer, shelter and volunteer flows; it does not replace them. Everything is labelled simulated or placeholder.

**What we should not do:**
- Remove the shelter and volunteer parts. The triage guide suggests it. That work is the DynamoDB transaction proof, and it appears in the recorded video.
- Add a vision model, Bedrock, react-i18next, Recharts, Amplify or EventBridge.
- Claim insurance outcomes, frost probability, or fuel or rupee savings as fact.

**Biggest concern:** `main` already has a finished submission: a deployed hosted demo, a 103-second video and a completed checklist. Any new feature that reaches the UI means three things:
1. The hosted site must be redeployed (AWS access needed) or it will lag the repo.
2. The video either gets re-recorded or no longer shows the latest product.
3. The new work must not break 78 + 39 backend, 108 Node and 14 Playwright tests.

The plan below guards against this. All new work goes on a feature branch. It adds only new routes, screens and data files. It leaves existing golden numbers untouched. It has a hard go/no-go checkpoint on Sat 19 Dec 20:00 IST.

---

## 2. Existing-system compatibility analysis

### 2.1 What exists today (verified on `main`)

**Backend layers** (each route has to work in all three):

| Layer | Path | Used by |
|---|---|---|
| Shared router | `backend/src/pehle_engine/api_service.py` (`ApiService._route`, regex routes `/v1/runs`, `/decisions`, `/alerts/{id}`, `/confirmation`, `/dashboard`, `/dispatch`, `/bundles/{id}/claim`, `/v1/preview`) | Hosted Lambda (`backend/lambdas/hosted.py`, `backend/hosted_app.py`) and lite store |
| Lite store | `backend/src/pehle_engine/run_store.py` (`RunStore`: runs, decisions, alerts, dashboard, dispatch, claims) | Hosted demo and unit tests |
| Moto local API | `backend/local_api.py` + `backend/local_demo.py` (port 8765; own URL routing at `local_api.py:217`) | Local dev, Playwright `webServer` |

**Engine modules:**
- `risk_model.py`: `compute_radiative_adjustment`, up to **1.8 °C** of leaf cooling from clear sky, low wind and a small dew gap. It also has `assess_night_risk` with hourly `HourlyRisk` rows and `minimum_exposure_hours`, and `assess_zone_exposure`.
- `cost_loss.py`: the cutoffs (farmer 20 %, shelter 35 %, volunteer 50 %).
- `forecast.py` and `forecast_alerts.py`, `escalation.py`, `fulfillment.py`, `transactions.py`, `timing.py`, `hindi.py`, `models.py`.
- `models.py` dataclasses: `HourlyForecast`, `CropRule`, `HourlyRisk` and `RiskAssessment`.

**Data** (`backend/data/`):
- `crops.json`: potato 0.0 °C, sourced. Mustard 1.0 °C, **placeholder**. Wheat −1.1 °C with a 2 h minimum exposure, sourced.
- `community.demo.json`, the replay community:
  - 3 zones: Market, North fields, Canal road.
  - 10 farmers (F01–F10). **Each has exactly one crop and one stage, and there is no field record.**
  - Shelters S1–S3, points P1 Market hall and P2 Canal depot, bundles B1–B3, volunteers Isha (V1) and Kabir (V2).
  - Scripted alerts and a scenario block.
- `sample_forecast_snapshot.placeholder.json`: the replay forecast. **Three models × four time points (21:00, 00:00, 03:00, 05:00), not hourly.**
- `forecast_updates.demo.json`: the 00:00 fourth model and the 03:00 revision.
- `khandauli.forecast.json`: a real Open-Meteo snapshot (GFS, ICON) for 17–18 Dec. **Its minimum is 8.3 °C.** No frost is possible on it even with aggressive pooling, so it cannot drive a frost-window demo.
- `community_seed.json`: an older, separate seed with farmer-01..10. It is not used by the replay.

**Frontend** (React 19 + Vite 6, no router, no TypeScript):
- `src/replayConfig.js`:
  - `TABS`: overview, forecast, farmer, community, dispatch, report.
  - `REPLAY_TICKS`: 20:59, 21:00, 21:15, 22:00, 00:00, 03:00, 05:00.
  - `FARMER_PROFILES`: F07, F08, F09.
  - `linkedView` reads `?at=&tab=`.
- Screens: `src/screens/*Screen.jsx`. Shell: `src/shell/` (Masthead, PrimaryNav, PresenterRail). Primitives: `src/ui/`.
- Story beats: `src/story.js` (7 beats). Charts: hand-rolled SVG (`ForecastBandChart.jsx`, `chartLayout.js`). There is no chart library.
- API client: `src/apiClient.js` (`fetchDecisions`, `fetchDashboard`, `fetchDispatch`, `claimBundle`, `updateDispatch`, …).

**Tests (baseline measured today on `main`):**

| Suite | Command | Result |
|---|---|---|
| Backend unit | `(cd backend && python3 -m unittest discover -s tests)` | 78 OK |
| Backend integration | `(cd backend && .venv/bin/python -m unittest discover -s integration)` | 39 OK (last recorded run) |
| Frontend logic | `node --test frontend/tests/*.test.js` | 108 pass |
| E2E | `npx playwright test` | 14 passed, 1 skipped (last recorded run) |

### 2.2 Multi-Field Triage Optimizer vs. the codebase

| Aspect | Finding |
|---|---|
| **Reusable components** | `crops.json` thresholds and sources. `assess_night_risk` hourly rows. `cost_loss.py` style (pure functions, explained output). `nextActions.js` and `zoneRanking.js` patterns for ranked lists. The `Card`, `Stat` and `Badge` primitives in `src/ui/index.jsx`. |
| **APIs** | No existing route fits. Add **`GET /v1/runs/{id}/field-plan`**, read-only and computed from the run's forecast at `as_of`. The guide's `POST /triage` with free inputs is replaced by query parameters for what-ifs, so it stays read-only and cacheable. |
| **Data models** | Missing: Farm, Field, Action option, Resource inventory, Triage plan. Farmers have one crop. A new **`backend/data/fields.demo.json`** is needed. Do not reshape `community.demo.json`, because golden numbers depend on it. |
| **Replay** | Deterministic if the plan is a pure function of (fixture, captures available at `as_of`, query overrides). No clock writes. |
| **Frontend screens** | New screen. The guide's "Who acts first?" headline fits the Field plan screen, not the Overview. |
| **Affected tests** | New tests only. Existing goldens are untouched unless the Overview or Report adds a Field plan summary line, and then `golden.spec.js` text checks need review. |
| **Architectural conflicts** | (1) The guide says to **remove the shelter, blanket and volunteer parts**. **Rejected**: they are the transaction proof and in the video. (2) The guide's `p(i)` is a *probability*. Pehle has only a model-agreement score. Using it inside an expected-value formula must be labelled "agreement-weighted", never "expected loss probability". (3) Floats: DynamoDB rejects them, so store integer rupees and per-mille scores. The lite store is in-memory, but hosted persistence must follow the same rule. |
| **Layer** | Pure Python engine module `triage.py`, then the shared router (`api_service.py`), then the Moto router (`local_api.py`), then a frontend screen. |

### 2.3 Frost Window & Fuel Scheduler vs. the codebase

| Aspect | Finding |
|---|---|
| **Reusable** | `HourlyForecast` already carries temp, dew point, cloud and wind. `compute_radiative_adjustment` already models clear and calm cooling. `assess_night_risk` already finds threshold hours and handles minimum exposure (wheat 2 h). `ForecastBandChart.jsx` and `chartLayout.js` already draw an SVG night chart with bands. |
| **APIs** | Same new route, `/field-plan`. The windows are part of the plan response. No separate `/window` route is needed, which avoids a second product. |
| **Data** | Needs per-field `position` (low/middle/high) and `depression`, action profiles (lead, buffer, rate, minimum run, stop-rule note) and pooling parameters. All go in `fields.demo.json` as placeholders. |
| **Replay** | **Conflict:** the replay forecast has 4 time points per model, but the scheduler needs hourly. **Resolution:** linear interpolation to hourly inside the new module only, labelled "interpolated between forecast hours". The existing snapshot is not edited, so existing goldens are safe. |
| **Double counting** | **Conflict:** the guide's `T_field = T_forecast + dT_pool` ignores that Pehle already subtracts up to 1.8 °C of radiative cooling. **Resolution:** `T_field = T_air − radiative_adjustment (existing) − pooling_extra(field)`. The pooling term is an *extra* offset for fields marked low. It is documented as such, so we do not cool the same field twice for the same reason. |
| **Frontend** | The night chart reuses the `ForecastBandChart` approach: hand-rolled SVG, no Recharts. |
| **Tests** | New tests. `test_hourly_risk.py` stays untouched. |
| **Conflicts** | The guide proposes Amplify, EventBridge, react-i18next and Recharts. **Rejected**: the existing stack is the SAM direct API (`infra/direct.yaml`), the replay clock, `coordLabels.js` and the Hindi helpers, plus SVG charts. The Open-Meteo fetch into S3 already exists (`ingest_forecast.py`) and is not needed for the demo. |
| **Layer** | Engine module `frost_window.py`, then `triage.py`, then the router, then the screen. |

### 2.4 Salvage & Claim Packager vs. the codebase

| Aspect | Finding |
|---|---|
| **Reusable** | The alert record (`alert_id`, `send_time`, `action_window`) gives the link from the claim to the original alert. The Dawn report (`ReportScreen.jsx`, `dawnReport.js`) is where the "after the freeze" step belongs. `strip_contact_details` in `run_store.py` is the privacy precedent. |
| **APIs** | Would need write routes (`POST /events`, photo presign, assess, packet). Pehle has no upload path and no S3 write from the browser today. |
| **Data** | Event, Photo, Assessment, Salvage decision and Packet are all new. Photos and geolocation are personal data. |
| **Replay** | The freeze happens *after* 05:00, the last tick. A post-freeze step needs a new tick (for example 08:00 "morning after") or a step outside the replay. A new tick touches `REPLAY_TICKS`, story beats, the presenter rail, and possibly Playwright tick counts. |
| **Frontend** | No form-heavy screen exists. Accessibility and mobile work for a form is non-trivial. |
| **Conflicts** | (1) **Insurance validity unverified.** Whether frost is an individually assessed localised peril under PMFBY is not confirmed. The intimation window ("72 hours") and the helpline numbers conflict across sources. (2) The guide's vision model fits the "AI for marketing" pattern we were told to avoid. (3) PDF generation (reportlab) is a new dependency, and so is a Lambda layer. |
| **Layer** | Would touch every layer and add S3 upload. Too large for the remaining time. |

---

## 3. Idea refinement

### 3.1 Triage optimizer

- **Core version:**
  - Per field, choose at most one action from {none, irrigate, cover}.
  - Maximise total net benefit under crew-hour and pump-hour limits, using exact enumeration over `3^n` (n ≤ 10, so ≤ 59,049 combinations).
  - Show the greedy plan beside it to prove the exact search matters.
  - Give each skipped field a reason.
- **Optional extras:**
  - "+1 crew hour" and "+1 pump hour" sensitivity, which is cheap and very demo-friendly.
  - A coordinator "exclude this field" or "force this action" override as a query parameter.
  - A robustness check across the forecast band (low and high agreement).
- **Risky or unnecessary:**
  - OR-Tools or PuLP at runtime: not needed for n ≤ 10, and it adds a Lambda package burden. Use them only as an offline cross-check if at all.
  - Invented effectiveness values presented as agronomy.
  - Irrigation timing advice stated as a recommendation: an Indian advisory disputes midnight tubewell irrigation. Phrase it as "action from your extension adviser's list".
- **Improvements over the guide:**
  - Use Pehle's agreement score, not "probability". Present the result as "agreement-weighted benefit under these placeholder assumptions".
  - Take the *hours* from the frost window rather than fixed numbers.
- **UX:**
  - One ranked list: "1. Field A: cover · 4 crew h". A resource bar shows "6 of 6 crew h used".
  - A collapsed "Why not greedy?" panel.
- **Fit with the story:** this is the coordinator's second decision before dawn, *which fields first*. It mirrors the blanket priority ranking the volunteer side already has.
- **Demo impact:** high. The ₹27,300 vs ₹17,600 exact-vs-greedy gap is a visible "aha".

### 3.2 Frost window and fuel scheduler

- **Core version:**
  - Hourly field temperature per field.
  - The frost window is the hours at or below `T_crit + margin`, with a one-warm-hour merge.
  - The run is `[start − lead, end + 1 + buffer]`.
  - Hours compare against a placeholder all-night run.
  - A conservative toggle widens the margin.
- **Optional extras:** a calibration-loop card with *simulated* min/max thermometer readings, and Polly reading the start and stop times.
- **Risky or unnecessary:**
  - Map-based field marking (Leaflet plus tile terms).
  - A terrain model (Copernicus).
  - A live Open-Meteo call in the demo path.
  - Heaters and wind machines: uncommon for smallholders, so mention them as an extension only.
- **Improvements:**
  - Reuse the existing radiative-cooling term (see 2.3), and add pooling only as an extra offset for low fields.
  - The scheduler must **never shorten a run below an action's `min_run_h`**, and must **never shorten when the conservative margin is on**.
  - Show "litres saved" only as "estimated with placeholder rates".
- **UX:**
  - The hero chart shows regional air, the field curve, a dashed threshold line and the shaded window.
  - The schedule card reads "Start 00:00, stop 05:00 · 5 h instead of 10 h (estimate)".
- **Fit:** this is the farmer's decision, *when to start and stop*. It turns the existing "action window" string on the alert into a computed window.
- **Demo impact:** high. "The regional number says safe; the low field crosses at 01:00" is the clearest single image of why hyperlocal matters.

### 3.3 Salvage and claim packager

- **Core version (if any):** a "morning after" record per field. Fields:
  - observed minimum (optional thermometer)
  - damage class (none/light/moderate/severe) picked against reference text
  - a note
  - a timestamp
  - a link to the original alert ID and the field plan
- The coordinator reviews it. A **printable** evidence summary (`window.print()` on an HTML page, no PDF library) carries the footer: "This record supports an official claim report. It does not replace it."
- **Optional extras:** the salvage comparison (wait / harvest early / replant / give up) with a break-even slider, and photos with SHA-256.
- **Risky or unnecessary:**
  - **A vision model**: AI for marketing, liability, and the farmer must confirm anyway.
  - An insurance claim submission or helpline integration.
  - Any "you are eligible" statement.
  - Aadhaar and bank fields.
  - Real geolocation.
- **Improvements:** call it an **"evidence record"**, never a "claim". Every insurer-facing statement says "check with your insurer or the PMFBY portal". The "do not plough or clear until surveyed" warning is shown only as "commonly advised; confirm with your insurer".
- **Fit:** it is *after* dawn, so it falls outside "three decisions before dawn". It extends the story into a fourth act, which dilutes the pitch. The guide itself warns about this.
- **Demo impact:** medium if done well, negative if it looks like we promise insurance payouts.

### 3.4 Combined ideas

1. **One pipeline, one screen.** The window feeds the triage plan's hours. Do not build a second dashboard (the guide says so too).
2. **Reuse the Done loop.**
   - "I started the pump at 00:00" uses the same confirm pattern as the alert. It is Scope B, because it needs a write route.
   - The coordinator sees "Field A run not confirmed" in the existing *Community* attention list.
3. **The Dawn report gains one line:** "Field plan: 2 of 3 fields covered; low field A protected 00:00–05:00 (simulated)".
4. **The post-freeze record links back** to `alert_id` and to the field-plan hash at 03:00. This is auditability without a claims product.

---

## 4. Unified product workflow

Replay night: 14–15 Jan 2026 (synthetic). Demo farm: **Sita's farm (F07, Market zone), fields A, B and C, simulated.**

| # | Step | User | Data created | Decision | Action | Replay time | Simulated? | Human approval | Frontend |
|---|---|---|---|---|---|---|---|---|---|
| 1 | Forecast arrives | System | Forecast capture (exists) | none | Store capture | 21:00 (3 models), 00:00 (+1), 03:00 (revised) | Yes: placeholder snapshot | No | Forecast screen (exists) |
| 2 | Frost window per field | System | `FrostWindow` per field (computed, not stored in Scope A) | Is the field at or below the threshold, and when? | Compute | Recomputed at 21:00, 00:00 and 03:00 from the captures available | Yes: interpolated hourly data, placeholder pooling | No | Field plan → night chart |
| 3 | Field prioritisation | Coordinator | `TriagePlan` (computed) | Which field gets which action within the resources | Compute exact plus greedy | Same ticks | Yes: placeholder values and costs | Scope A: none. Scope B: coordinator approves | Field plan → ranked list |
| 4 | Fuel and protection schedule | Farmer and coordinator | `ActionSchedule` rows | Start and stop time per chosen action | Compute; show a schedule card | Same ticks | Yes: placeholder rates | Scope B: farmer confirms the start | Field plan → schedule; Farmer phone gains one line (Scope B) |
| 5 | Freeze | Nature | none | none | none | 01:00–04:00 on field A (simulated) | **Simulated, never observed** | No | Chart shading |
| 6 | Damage assessment | Farmer | `FreezeObservation`, `DamageAssessment` | Damage class | Fill the form | New tick 08:00 "morning after" (Scope B+) | Yes | Farmer confirms their own entry | Report → morning-after card (Scope B+) |
| 7 | Salvage | Farmer | `SalvageRecommendation` | Wait, harvest early, replant or give up | Compare options | 08:00 | Yes: placeholder prices | Farmer decides; the app never decides | Scope C |
| 8 | Evidence package | Farmer and coordinator | `EvidenceItem`, `ClaimPackage` (**evidence record**) | What to keep | Generate a printable record | 08:00 | Yes | Coordinator reviews | Scope B (print view) or C (PDF) |
| 9 | Coordinator review | Coordinator | `CoordinatorReview`, `AuditEvent` | Approve the plan, flag missing records | Approve or flag | 21:15–05:00 (plan); 08:00 (record) | Yes | **Yes** | Community attention list |
| 10 | Community follow-up | Coordinator | Dawn report lines | What to follow up on | Read the report | 05:00 | Yes | No | Dawn report (exists) |

---

## 5. Feature-by-feature requirements

### 5.1 Frost Window & Fuel Scheduler (FW)

- **Objective:** for each field, show when it is expected to cross its crop threshold tonight and the shortest protective run, as an estimate.
- **Users:**
  - The coordinator (primary on the Field plan screen).
  - The farmer (one schedule line on the phone, Scope B).
  - The judge (story).
- **User stories:**
  - FW-1: As a coordinator I see, per field, the hours the field estimate is at or below the crop threshold, so I know which field is cold when.
  - FW-2: As a farmer I see "start 00:00, stop 05:00", so I don't run the pump all night.
  - FW-3: As a coordinator I flip "conservative" and see windows widen when models disagree.
  - FW-4: As a judge I see the regional curve stay above the threshold while the low field crosses it.
- **Journey:** open Field plan at 21:15 → chart for field A → schedule card → toggle conservative → scrub to 03:00 and see the window recomputed.
- **Functional:**
  - Hourly interpolation of each model.
  - Field temperature from air minus the existing radiative adjustment minus extra pooling.
  - Windows with the one-warm-hour merge.
  - Run = lead and buffer, clamped to the night range and to `min_run_h`.
  - Naive hours = placeholder night length.
  - Saving shown only with an "estimate" label.
  - Margin: expected = 0, conservative = half the model spread at that hour (min 0.5 °C, placeholder rule).
  - The wheat 2 h minimum exposure is respected: a 1 h dip is "watch", not a window.
- **Non-functional:**
  - Pure and deterministic. The same inputs give byte-identical JSON.
  - Under 50 ms for 10 fields.
  - No network in the computation.
- **Frontend:** `FieldNightChart.jsx` (SVG), `ScheduleCard`, conservative toggle.
- **Backend:** `backend/src/pehle_engine/frost_window.py`.
- **Data:** `fields.demo.json` (fields, action profiles, pooling parameters, night range).
- **API:** part of `GET /v1/runs/{id}/field-plan?as_of=&conservative=`.
- **Replay:** uses only the captures with `fetched_at ≤ as_of`. Before 21:00 the response is `{"status":"no_forecast"}`.
- **Notification:** none in Scope A. Scope B adds a phone line, with no SMS.
- **Audit:** the response includes `inputs_hash` (SHA-256 of canonical inputs) and `assumptions[]`.
- **Accessibility:**
  - The chart has a `<title>`/`<desc>` and a data table fallback ("Show hours as table").
  - The window is not conveyed by colour alone (hatch pattern plus text).
- **Privacy/safety:**
  - Advisory wording only.
  - A stop-rule note for each action ("Do not stop sprinkler irrigation early; follow extension guidance").
  - Never shorten below the guidance.
- **Demo:** the "false comfort" chart.
- **Limitations:**
  - Pooling parameters are unvalidated.
  - A coarse model cannot see a single hollow.
  - Interpolation between 3-hourly points smooths the real curve.

### 5.2 Multi-Field Triage Optimizer (TR)

- **Objective:** assign at most one protective action per field so that the agreement-weighted benefit is highest within the crew and pump hours available, and explain the choice.
- **Users:** coordinator (primary), judge.
- **User stories:**
  - TR-1: I see a ranked list "who acts first".
  - TR-2: I see why a field was skipped.
  - TR-3: I see that exact beats greedy, and by how much.
  - TR-4: I add one crew hour and see the plan change.
  - TR-5 (Scope B): I exclude a field and approve the plan.
- **Journey:** Field plan → "Plan" panel → read the ranking → open "Why not greedy?" → press "+1 crew hour".
- **Functional:**
  - Benefit `B(i,a) = s(i)·V(i)·e(a) − c(i,a)`, where `s` is the field agreement score (per-mille).
  - Exact enumeration.
  - Greedy baseline (benefit per unit of the scarcest resource).
  - Deterministic tie-break: higher benefit, then fewer crew hours, then field ID ascending.
  - Skip reasons: `no_window`, `no_resources`, `negative_benefit`, `action_not_allowed`, `excluded_by_coordinator`.
  - Sensitivity +1 crew and +1 pump.
- **Non-functional:**
  - n ≤ 10 fields is enforced (400 above that).
  - Integer rupees.
  - Under 200 ms worst case.
- **Frontend:** `TriagePlanCard`, `ResourceBar`, `GreedyCompare`, `WhatIfButtons`.
- **Backend:** `backend/src/pehle_engine/triage.py`.
- **Data:** fields, resource inventory, action options with effectiveness, costs and usage (placeholders).
- **API:** same `/field-plan` route; query `crew_hours`, `pump_hours`, `exclude`, `force` (Scope B).
- **Replay:** pure; recomputed at each tick.
- **Notification:** none.
- **Audit:** `inputs_hash`, `solver: "exact-enumeration"`, `combinations_checked`.
- **Accessibility:** ranked `<ol>`, and resource bars with text values.
- **Privacy/safety:** no farmer contact data. Field names are synthetic.
- **Demo:** exact ₹27,300 vs greedy ₹17,600; +1 crew h → ₹37,950.
- **Limitations:**
  - Effectiveness and value are invented.
  - The agreement score is not a probability.
  - There is one action per field, and no partial cover.

### 5.3 Post-Freeze Salvage & Claim Packager (SC)

- **Objective:** help a farmer keep a timestamped, reviewable *record* of what happened after a frost night, linked to the alert that preceded it, without claiming any insurance outcome.
- **Users:** farmer (entry), coordinator (review), judge.
- **User stories:**
  - SC-1: As a farmer I record "field A, moderate damage, note" in the morning.
  - SC-2: As a coordinator I see which fields have no record yet.
  - SC-3: As a farmer I print one page that lists the alert, the plan, my record and the time.
  - SC-4 (C): As a farmer I compare salvage options.
- **Functional (Scope B):**
  - Form fields: field, damage class, area affected (fraction placeholder), note ≤ 500 characters, optional thermometer minimum.
  - Server timestamp, idempotency key, link to `alert_id` and `field_plan_hash`.
  - Coordinator review (accept, or ask for more).
  - A print view.
- **Non-functional:** no photos, no geolocation, no IDs in Scope B. Duplicate submits return the same record.
- **Frontend:** `MorningAfterCard` on the Report screen and `EvidenceRecordPrint`.
- **Backend:** `evidence.py`, plus `POST /v1/runs/{id}/fields/{field_id}/observations` and `GET /v1/runs/{id}/evidence`.
- **Replay:** needs a new tick at 08:00 or a "morning after" toggle after 05:00. This is decision D7.
- **Notification:** none.
- **Audit:** every write appends an `AuditEvent`.
- **Accessibility:** labelled form controls, error text tied to fields with `aria-describedby`, and large touch targets on phones.
- **Privacy/safety:**
  - "Simulated" watermark on the print view.
  - The insurer-process text is marked "unverified; check pmfby.gov.in or your insurer".
- **Demo:** 15 seconds at most, if built at all.
- **Limitations:** this is not a loss assessment, not a claim and not an insurance-recognised document.

---

## 6. Detailed task breakdown

Conventions:
- **Effort** is focused developer-hours.
- **Scope** tags show which plan in §15 includes the task.
- All work goes on branch `feature/field-plan`, merged to `main` via PR only after Phase 7 passes.
- "Par." is short for parallelisable.

### Phase 0: Baseline and preparation

**T0.1 Record baseline and branch** · Scope A · S · 0.5 h · demo impact none · risk low · Par. no
- **Problem:** we cannot prove "no regressions" without a baseline.
- **Steps:**
  1. `git checkout main && git pull --ff-only`.
  2. `git checkout -b feature/field-plan`.
  3. Run the four suites in §2.1.
  4. Paste the results into the PR description draft.
- **Files:** none.
- **Acceptance:** 78 / 39 / 108 / 14+1 skip recorded with the date.
- **DoD:** branch pushed.
- **Fallback:** if any suite is red on `main`, stop and fix that first in its own PR.

**T0.2 Freeze the decisions in §17.10** · Scope A · S · 0.5 h · Par. no
- **Problem:** coding before decisions D1–D9 are settled causes rework.
- **Steps:**
  1. The user answers D1–D9.
  2. Record the answers at the top of this doc under "Decisions log".
- **Acceptance:** each decision has an answer and a date.
- **Dependency:** user approval.

**T0.3 Snapshot the golden numbers** · Scope A · S · 0.5 h · Par. yes
- **Problem:** the new work must not move the existing goldens.
- **Steps:** list the current golden strings (21:15 lanes; 0/8→1/8; 00:00 "15 of 27 covered · 12 still needed"; 03:00 race text; 05:00 report lines) in `frontend/e2e/golden.spec.js` comments. Confirm they all appear there.
- **Files:** none (read only).
- **Acceptance:** every golden has an assertion.

### Phase 1: Shared data and domain model

**T1.1 Create `fields.demo.json`** · Scope A · M · 1.5 h · risk medium · Par. no (blocks Phase 2–3)
- **Problem:** there is no per-field data.
- **Objective:** one simulated farm with three fields, plus action profiles, resources and pooling parameters, all labelled.
- **Steps:**
  1. Create `backend/data/fields.demo.json` with `_notice`, `simulated: true`, and `farm` {`farm_id: "farm-F07"`, `farmer_id: "F07"`, `zone_id: "agra-khandauli-01"`}.
  2. Add `fields` A (potato, green_foliage, position low, depression 1.0, area 1.0 acre), B (mustard, pod_filling, middle, 0.4, 0.75 acre) and C (wheat, flowering, high, 0.0, 0.5 acre).
  3. Add `value_inr` per field: A 60,000, B 45,000, C 30,000. These are copied from the triage guide example and are **placeholders**.
  4. Add `actions`: irrigate {effectiveness 0.5, lead_h 1, buffer_h 1, rate_l_per_h 2, min_run_h 2, stop_rule_note, source "placeholder"}, and cover {effectiveness 0.8, lead_h 1, buffer_h 0, rate_l_per_h 0, min_run_h 0, crew-hour cost per field}.
  5. Add per-field `action_costs`: the guide's costs and usage (A irrigate ₹400 / 2 crew / pump = run hours; cover ₹1,500 / 4 crew; and so on).
  6. Add `resources` {crew_hours 6, pump_hours 3}.
  7. Add `pooling` {d_max_c 2.0, w0_kmh 10, placeholder: true}.
  8. Add `night` {start "21:00", end "07:00"} and `fuel_price_inr_per_l` 90 (placeholder).
- **Files:** `backend/data/fields.demo.json` (new).
- **Data:** see §12.
- **Replay:** static fixture.
- **Tests:** T1.3.
- **Acceptance:** every numeric field has a sibling `*_source` or sits under a `placeholder: true` object. Field crops exist in `crops.json`.
- **DoD:** fixture loads and the schema test passes.
- **Fallback:** hard-code the same values in a Python constant module.

**T1.2 Domain dataclasses** · Scope A · S · 1 h · Par. after T1.1
- **Steps:** in `backend/src/pehle_engine/models.py` add frozen dataclasses `Field`, `ActionProfile`, `ActionOption`, `ResourceInventory`, `FrostWindow`, `RunSchedule`, `TriageChoice` and `TriagePlan`. Add `load_field_fixture(path)` in a new `fields.py` that validates and returns them.
- **Files:** `models.py` (additive only), `fields.py` (new).
- **Acceptance:** existing imports are unchanged, and the 78 unit tests still pass.

**T1.3 Fixture validation tests** · Scope A · S · 0.5 h
- **Location:** `backend/tests/test_fields_fixture.py`.
- **Tests:**
  - Every crop has a `crops.json` rule.
  - Depression is in [0, 1].
  - Effectiveness is in (0, 1].
  - All money values are integers.
  - `simulated` is true.
- **Acceptance:** tests pass.

**T1.4 Hourly interpolation helper** · Scope A · S · 1 h
- **Problem:** the replay captures have 4 time points, but the window needs hourly data.
- **Steps:** `interpolate_hourly(series: list[HourlyForecast]) -> list[HourlyForecast]` in `frost_window.py`. It interpolates temp, dew, cloud and wind linearly between the given hours, keeps the original points exactly, and marks interpolated rows with `interpolated=True`. It is a new dataclass field with default False, so the change is additive.
- **Tests:**
  - 00:00 = 4.5 and 03:00 = 2.4 → 01:00 = 3.8 and 02:00 = 3.1.
  - Original points are unchanged.
  - Midnight crossing.
- **Acceptance:** results round to 2 decimals.

### Phase 2: Multi-Field Triage Optimizer

**T2.1 Exact solver** · Scope A · M · 2 h · demo high · risk low · Par. yes (with T3.1)
- **Steps:**
  1. `triage.py: solve_exact(fields, options, resources) -> TriagePlan`.
  2. Use `itertools.product` over `[None, *allowed]` per field, pruning as soon as a partial sum exceeds a resource limit.
  3. Use the tie-break from §5.2.
  4. Use integer arithmetic. `benefit = score_pm * value_inr * eff_pm // 1_000_000 − cost_inr`.
- **Acceptance:** guide example (score A 600, B 500, C 300; crew 6, pump 3) → cover A, ₹27,300.

**T2.2 Greedy baseline** · Scope A · S · 1 h
- **Steps:** `solve_greedy(...)`: sort options by benefit ÷ (usage of the scarcest resource), then take the best per field while it fits.
- **Acceptance:** guide example → irrigate A, ₹17,600; gap ₹9,700.

**T2.3 Skip reasons and explanation** · Scope A · S · 1 h
- **Steps:** each non-chosen field gets one reason code plus a human sentence. Example: "Field C: covering needs 6 crew h; 2 left after field A."
- **Acceptance:** every field appears in the output exactly once, either as chosen or skipped.

**T2.4 Sensitivity** · Scope A · S · 0.5 h
- **Steps:** re-solve with +1 crew and with +1 pump, and report the deltas.
- **Acceptance:** guide example → `extra_crew_hour_gain_inr: 10650`, `extra_pump_hour_gain_inr: 950`. **This corrects the guide, which prints 0 for both.**

**T2.5 Solver tests** · Scope A · M · 1.5 h
- **Location:** `backend/tests/test_triage.py`.
- **Tests:** see §13 (TR-T1…TR-T9).

### Phase 3: Hyperlocal Frost Window and Fuel Scheduler

**T3.1 Field temperature** · Scope A · S · 1 h · Par. yes
- **Steps:**
  - `field_temperature(hour: HourlyForecast, field, pooling) -> float`.
  - It computes `air − compute_radiative_adjustment(hour) − d_max·depression·calm·clear`, where `calm = max(0, 1 − wind/w0)` and `clear = 1 − cloud/100`.
  - It returns the value plus its components, for the explanation.
- **Acceptance:** wind ≥ w0 → pooling 0; cloud 100 → pooling 0; depression 0 → pooling 0.

**T3.2 Windows and schedule** · Scope A · M · 1.5 h
- **Steps:**
  - `frost_windows(hours, temps, t_crit, margin, min_exposure_h)` uses hour offsets from 18:00 so midnight is safe, and merges across a single warm hour.
  - `run_schedule(window, profile, night)`: start = first − lead; stop = last + 1 + buffer. Clamp to the night range. Extend to `min_run_h` if needed, and never shorten.
  - `naive_hours` = the night length.
  - `fuel_saved_l = (naive − run) × rate` (0 if rate is 0).
- **Acceptance:** the guide example → one window 01:00–03:00, run 00:00–05:00, 5 h, 10 L saved, ₹900.

**T3.3 Margin rule and conservative mode** · Scope A · S · 1 h
- **Steps:**
  - Expected margin = 0.
  - Conservative margin = max(0.5, half the min-to-max spread across models at that hour). This is a placeholder rule, labelled.
  - The field score per mille = 1000 × (models whose field temperature reaches the threshold within the window) ÷ (models). This mirrors the existing agreement idea.
- **Acceptance:**
  - The conservative run is never shorter than the expected run, tested over all fixture fields and ticks.
  - The guide example with margin 1.0 gives 00:00–06:00, 6 h.

**T3.4 Pipeline: windows → triage hours** · Scope A · M · 1.5 h
- **Steps:**
  1. `build_field_plan(fixture, captures, as_of, conservative, overrides) -> dict`.
  2. Per field: interpolate, compute field temperatures per model, take the ensemble median curve for display and the per-model results for the score.
  3. Compute the window and schedule.
  4. Set irrigate pump hours = run hours; cover crew hours from the fixture.
  5. Call the solver and add sensitivity.
  6. Add `assumptions[]`, `inputs_hash` and `forecast_fetched_at`.
- **Acceptance:** at `as_of` 20:59 → `status: no_forecast`. At 21:15, 00:00 and 03:00 → a plan exists, and golden values are frozen in the test (computed once, reviewed by hand, then pinned).

**T3.5 Frost window tests** · Scope A · M · 1.5 h
- **Location:** `backend/tests/test_frost_window.py`.
- **Tests:** see §13 (FW-T1…FW-T10).

### Phase 4: Post-Freeze Salvage and Claim Packager

**T4.0 Verify the insurance facts before any code** · Scope B · S · 1 h · risk high
- **Steps:**
  - Read pmfby.gov.in and the current PMFBY operational guidelines.
  - Answer three questions. Is frost covered as a localised or individual peril, or only through area-yield loss? What is the intimation window? What is the official helpline?
  - Record the answers with URLs and the access date in `docs/crop-evidence.md`.
- **Acceptance:** each answer has a source, or is marked "unverified".
- **Fallback:** if any answer is unverified, all insurer-facing text says "check with your insurer", and the 72-hour countdown is **not** built.

**T4.1 Observation and assessment write route** · Scope B · M · 3 h
- **Steps:**
  1. Add `evidence.py` with `record_observation(run, field_id, body, server_time)`.
  2. Validate the body (damage class enum, note ≤ 500 characters, min temperature in −15..15 or null, idempotency key required).
  3. Store it under the run in `RunStore` and in the Moto tables.
  4. Append an audit event.
  5. Add routes in `api_service.py` and `local_api.py`.
- **Files:** `evidence.py`, `run_store.py`, `api_service.py`, `local_api.py`, `local_demo.py`.
- **Acceptance:** 201 on first write, 200 with the same body on a duplicate key, 400 on invalid input, 403 for a farmer writing another farmer's field.

**T4.2 Evidence record GET and print view** · Scope B · M · 2 h
- **Steps:**
  - `GET /v1/runs/{id}/evidence?field_id=` returns the alert, field-plan hash, observations, reviews and a simulated watermark.
  - Add a frontend `EvidenceRecordPrint.jsx` with a print stylesheet.
- **Acceptance:** the print preview shows the watermark and the footer disclaimer, and has no contact data.

**T4.3 Coordinator review** · Scope B · S · 1.5 h
- **Steps:** `PUT /v1/runs/{id}/evidence/{obs_id}/review` with {decision: accepted|needs_more, note}. Coordinator only. Audit event.
- **Acceptance:** a farmer gets 403, and a second review overwrites with an audit trail.

**T4.4 Salvage comparison** · Scope C · M · 3 h
- **Steps:**
  - A pure function in `salvage.py` implementing E_wait, E_harvest, E_replant and give-up = 0, plus a break-even `q`.
  - A frontend slider.
- **Acceptance:** the guide example gives wait ₹29,000, harvest ₹22,200, replant ₹16,000 and break-even q ≈ 0.31. These must be reproduced from the guide's inputs before use. The guide's input values have not been re-derived in this plan, so they are flagged for verification in T4.4.

**T4.5 Photos with hash, presigned S3 upload, PDF** · Scope C · L · 8 h+
- **Verdict:** out of the hackathon.

**T4.6 Vision damage estimate** · Scope C · L
- **Verdict:** not recommended (§16).

### Phase 5: Unified frontend experience

**T5.1 Add the Field plan tab** · Scope A · S · 1 h
- **Steps:**
  - Add `{ id: "fields", label: "Field plan", short: "Fields", icon: "fields" }` to `TABS` in `replayConfig.js`, between forecast and farmer.
  - Add an icon in `src/ui/icons.jsx`.
  - Route it in `App.jsx`.
  - `linkedView` accepts `?tab=fields`.
- **Tests:** `frontend/tests/overhaulLogic.test.js` gets a new case for `linkedView("?tab=fields")`.
- **Acceptance:**
  - The tab is reachable on desktop and on the phone bottom bar.
  - The phone bottom bar still fits 7 items at 360 px. If not, see decision D3.

**T5.2 `fieldPlan.js` client and view-model** · Scope A · S · 1 h
- **Steps:**
  - `apiClient.js: fetchFieldPlan(runId, {asOf, conservative, crewHours, pumpHours})`.
  - `src/fieldPlan.js` holds pure helpers: format the schedule sentence, resource bar fractions, and labels for placeholder badges.
- **Tests:** `frontend/tests/fieldPlan.test.js`.

**T5.3 `FieldNightChart.jsx`** · Scope A · M · 2.5 h
- **Steps:**
  - An SVG chart using `chartLayout.js` scales.
  - Regional air median line, field line, dashed threshold, hatched window, and run bracket.
  - `<title>`/`<desc>` plus a "Show as table" toggle.
- **Acceptance:**
  - Axe passes.
  - Readable at 360 px.
  - The window is visible without colour (hatch plus label).

**T5.4 `FieldPlanScreen.jsx`** · Scope A · M · 2.5 h
- **Steps:**
  - A header and the simulated notice.
  - A field selector (A, B, C chips).
  - Chart.
  - Schedule card.
  - Triage card (ranked list, resource bars, skipped reasons).
  - A "Why not greedy?" disclosure.
  - What-if buttons "+1 crew h" and "+1 pump h" (they call the API with overrides, read-only).
  - Conservative toggle.
  - An assumptions list.
  - Loading, empty ("No forecast yet at 20:59"), error and stale states.
- **Acceptance:** all states render, and the numbers match the backend response.

**T5.5 Story beat and presenter rail** · Scope A · S · 1 h
- **Steps:**
  - Insert one beat in `src/story.js` after the forecast beat: "Which field, and when?", focus `fields`, at 00:00.
  - Update `story.test.js` for 8 beats.
- **Acceptance:** the presenter rail shows the beat, and the existing beats are unchanged in text.

**T5.6 Overview and Dawn report one-liners** · Scope B · S · 1 h
- **Steps:** add one summary line each. No golden lines are changed.
- **Acceptance:** `golden.spec.js` is still green, with no text collisions.

**T5.7 Farmer phone schedule line** · Scope B · S · 1 h
- **Steps:** for F07 only, show "Field A: start 00:00, stop 05:00 (estimate)" under the existing card.
- **Acceptance:** the Done flow is unchanged, and 0/8→1/8 is still true.

**T5.8 Morning-after card and print view** · Scope B · M · 3 h · depends on T4.1–T4.3.

### Phase 6: Replay and demo integration

**T6.1 Route in all three backends** · Scope A · M · 2 h
- **Steps:**
  1. Add `FIELD_PLAN_ROUTE = re.compile(r"^/v1/runs/([^/]+)/field-plan$")` in `api_service.py`. It is GET only and coordinator only for overrides. Farmers may GET their own farm.
  2. Add the same path in `local_api.py`'s `route[2]` switch.
  3. Have the lite store and the Moto store expose `get_captures(run_id, as_of)`, reusing the existing capture logic.
- **Acceptance:** an integration test in `backend/integration/test_local_api.py` plus a unit test in `test_api.py` give identical JSON from both backends for the same run and `as_of`.

**T6.2 Replay determinism** · Scope A · S · 1 h
- **Steps:** for each tick, call twice → identical `inputs_hash` and body. Scrubbing backward (03:00 → 21:15) gives the 21:15 body exactly.
- **Acceptance:** test passes.

**T6.3 Hosted redeploy** · Scope A (if D6 = redeploy) · S · 1 h · **needs user approval and AWS access**
- **Steps:**
  1. `scripts/aws-direct.sh` deploy.
  2. Hosted Playwright run against `PEHLE_SITE_URL`.
- **Fallback:** keep the current deployment and state in the README that Field plan is local-only.

**T6.4 Demo script update** · Scope A · S · 1 h
- **Steps:** add the Field plan segment to `demo_script.md` (§14).

### Phase 7: Testing and reliability

**T7.1 Playwright Field plan flow** · Scope A · M · 2 h
- **Location:** `frontend/e2e/golden.spec.js`.
- **Flow:** open the tab at 00:00 → the field A window text is visible → schedule "5 h" (or the pinned value) → press +1 crew → plan text changes → conservative toggle → the run is not shorter.
- **Variants:** desktop and @phone.

**T7.2 Axe on the new screen** · Scope A · S · 0.5 h
- **Steps:** add `fields` to the axe loop.

**T7.3 Full regression** · Scope A · S · 1 h
- **Steps:** run all four suites on a freshly started API and record the counts.
- **Acceptance:** 78 + new / 39 + new / 108 + new / 14 + new, all green.

**T7.4 Error recovery** · Scope A · S · 1 h
- **Steps:** API down → the screen shows a retry, and other screens are unaffected. A lost run gives REPLAY_EXPIRED and the existing reset message.

### Phase 8: Documentation and hackathon submission

**T8.1 Docs** · Scope A · S · 1.5 h
- **Steps:**
  - `docs/field-plan.md`: method, formulas, every placeholder, limits.
  - `docs/api.md`: the new route.
  - README: a section plus a screenshot.
  - `docs/crop-evidence.md`: the action profiles' sources (or "placeholder").

**T8.2 Submission artefacts** · Scope A · S · 1 h
- **Steps:**
  - Update the checklist lines for the new feature.
  - Decide on the video (D6).
  - Make sure no claim words are used ("frost probability", "saved", "validated", "AI-powered").

**T8.3 Wording audit** · Scope A · S · 0.5 h
- **Steps:** `grep -rniE "probability|saved|guarantee|insurance claim|validated|AI-powered" frontend/src docs README.md` and fix any new hits.

---

## 7. Multi-Field Triage Optimizer plan

**Field representation:** `Field {field_id, farm_id, name, crop, stage, area_acres, position, depression, value_inr, allowed_actions[]}`. `value_inr` stands in for area × yield × price × stage loss share and is one **placeholder** integer per field.

**Ranking model (all values placeholders, labelled in the UI):**

```
s(i)      field agreement score, per mille (0–1000)
          = 1000 × (#models whose field temperature reaches T_crit + margin for ≥ min_exposure_h) / #models
          This is model agreement, NOT a probability of frost.
V(i)      value at risk tonight, integer ₹ (placeholder)
e(a)      action effectiveness, per mille (irrigate 500, cover 800 — placeholders from the guide)
c(i,a)    action cost, integer ₹ (placeholder)
B(i,a)    = s(i)·V(i)·e(a) / 1,000,000 − c(i,a)          (integer division)
B(i,none) = 0
maximise Σ B(i, a_i)  s.t.  Σ crew(i,a_i) ≤ crew_hours,  Σ pump(i,a_i) ≤ pump_hours,  one a_i per field
```

**Inputs:**
- crop and stage → `T_crit` and `min_exposure_h` (from `crops.json`)
- vulnerability → depression and position
- exposure → the window from §8
- value at risk → `V`
- resources → crew and pump hours
- timing → the pump hours for irrigation equal the run hours from the schedule

**Impossible actions:**
- An action is not in the crop's `allowed_actions` (for example "cover" on a tall crop if the fixture says so).
- The action's single usage exceeds the total resource.
- The window is empty, giving `no_window`.
- The window starts before `as_of` + lead. This gives `too_late` and is shown as "window already started; check field". Scope A shows the label only.

**Resource allocation:** exact enumeration over at most 3^10. Prune partial assignments that already exceed a limit. Also report the greedy result and the gap.

**Coordinator override (Scope B):** `exclude=B` and `force=A:cover` query parameters. Forced actions are fixed first, and the rest are optimised. The response flags `overrides_applied`. Approval writes an audit event (`PUT …/field-plan/approval`).

**Uncertainty:**
- Show `s(i)` as "2 of 3 models" text, not a percentage.
- Conservative mode raises the margin, which can raise `s` and widen windows.
- The robustness stretch (Scope C) solves at low and high band edges and highlights choices that stay the same.

**Explanation:** per chosen field, "why": the score, value, action, hours used and benefit. Per skipped field, the reason code and a sentence. Plus the greedy comparison.

**Conflicts and ties:** the tie-break is benefit descending, then total crew hours ascending, then a lexicographic field-ID string of the chosen set. This is documented and tested.

**Deterministic replay:** pure function, integer maths, sorted iteration, and no randomness or time calls.

**Frontend:** the triage card on the Field plan screen (§10).

**Worked example (verified with a script on 18 Dec 2026):**

| Resources | Exact plan | Exact ₹ | Greedy plan | Greedy ₹ |
|---|---|---|---|---|
| 6 crew, 3 pump | cover A | 27,300 | irrigate A | 17,600 |
| 7 crew, 3 pump | cover A + irrigate B | 37,950 | — | — |
| 6 crew, 4 pump | irrigate A + irrigate B | 28,250 | — | — |
| 8 crew, 3 pump | cover A + irrigate B | 37,950 | — | — |
| 9–10 crew, 3 pump | cover A + cover B | 43,300 | — | — |

The guide's sample response gives `extra_crew_hour_gain_inr: 0` and `extra_pump_hour_gain_inr: 0`. **That is wrong.** The correct values are ₹10,650 and ₹950. Our test pins the corrected values.

**Testing:** see §13, TR-T1 to TR-T9.

---

## 8. Hyperlocal Frost Window and Fuel Scheduler plan

**Zones vs fields:**
- A zone (Market, North fields, Canal road) keeps its existing zone air score and alerts.
- A field belongs to a farm in a zone and inherits the zone's forecast captures.
- The field adjustment is local and only affects the Field plan. It **does not** change zone alerts, cutoffs or golden numbers.

**Field temperature:**

```
T_field(h) = T_air(h) − radiative_adjustment(h) − d_max · depression(i) · calm(h) · clear(h)
calm(h)  = max(0, 1 − wind_kmh(h) / w0)
clear(h) = 1 − cloud_pct(h) / 100
radiative_adjustment = existing risk_model.compute_radiative_adjustment (≤ 1.8 °C)
d_max = 2.0 °C, w0 = 10 km/h, depression low 1.0 / middle 0.4 / high 0.0   ← ALL DEMO PLACEHOLDERS
```

**Timing:**
- Hours are counted from 18:00, so midnight does not break the arithmetic.
- The night range is 21:00–07:00 (placeholder; 10 h naive run).
- Windows merge across one warm hour.

**Resources:**

| Resource | In scope? | Note |
|---|---|---|
| Pump / irrigation | Yes | Fuel rate 2 L/h placeholder; run hours from the window |
| Crop cover | Yes | Crew hours; no fuel |
| Fuel | Yes, derived | Litres = run hours × rate; ₹ = litres × 90 placeholder |
| Heaters / wind machines | No | Uncommon for smallholders; roadmap only |
| Blankets | **Not crop blankets.** | Pehle's blankets are for *people* in shelters (bundles B1–B3). Do not merge the two resource pools. |

**Fuel allocation:** fuel follows from the chosen irrigation runs. There is no separate fuel optimisation in Scope A. Scope C could add a fuel cap as a third knapsack constraint.

**Scheduling:**
- start = first frost hour − lead
- stop = last frost hour + 1 + buffer
- The run is clamped to the night range, then extended to `min_run_h`.
- **The run is never shortened below guidance.** The sprinkler stop-rule note is shown verbatim from the fixture.

**Forecast updates:**
- At 00:00 the fourth model arrives, and at 03:00 the revision.
- The plan is recomputed from the captures available at `as_of`.
- The screen shows "Plan updated at 03:00: window for A now 01:00–04:00 (was 02:00–04:00)". This is a diff line using the `revisionDiff.js` pattern.

**Uncertainty:** the conservative margin (§T3.3). The score is shown as "n of m models".

**Coordinator approval and changes:** Scope B (`…/field-plan/approval`). In Scope A the plan is advisory and read-only.

**Missed or expired actions:**
- If `as_of` > recommended start and there is no confirmation (Scope B), show "Start time passed, not confirmed". This is flagged in the coordinator attention list.
- In Scope A, show "Start time has passed" only.

**Five states, always distinct in UI and data:**

| State | Field name | Label shown | Source |
|---|---|---|---|
| Forecast estimate | `field_temp_c[]` | "Estimated field temperature (model + placeholder adjustment)" | Computed |
| Recommended action window | `run.start/stop` | "Suggested run (estimate)" | Computed |
| Confirmed action | `confirmed_at` (B) | "Farmer confirmed start at …" | Farmer write |
| Completed action | `completed_at` (B/C) | "Farmer reported stop at …" | Farmer write |
| Simulated result | `simulated_outcome` | "Simulated night; nothing observed" | Fixture |

**Visuals:** the night chart (two lines, threshold, hatched window, run bracket), a schedule card, and an assumptions list.

**Replay clock:**

| Tick | Field plan |
|---|---|
| 20:59 | "No forecast yet" |
| 21:00, 21:15, 22:00 | Plan from the 21:00 capture |
| 00:00 | Recomputed with the fourth model |
| 03:00, 05:00 | Plan from the revised capture |

**Worked example (guide, verified):** field temps 21:00–06:00 = 7.5, 5.0, 2.0, 0.0, −1.5, −2.0, −2.0, −1.2, 0.2, 3.0. With T_crit −1.5, lead 1, buffer 1:
- Window 01:00–03:00. Run 00:00–05:00 = 5 h vs 10 h. 10 L saved, ₹900 (all placeholders).
- With margin +1.0: window 01:00–04:00, run 00:00–06:00 = 6 h.

Both are unit tests.

**Testing:** see §13, FW-T1 to FW-T10.

---

## 9. Post-Freeze Salvage and Claim Packager plan

> **Rule for this whole section:** nothing produced by Pehle is an insurance claim, a loss assessment or a verified damage result. Every screen and document says "Simulated record · not a claim · not a loss assessment".

| Topic | Plan |
|---|---|
| **Observations** | `FreezeObservation`: optional thermometer minimum, time read, note. Scope B. |
| **Damage** | `DamageAssessment`: class none/light/moderate/severe chosen against *text* reference cards. Fraction of area affected is entered by the farmer. Pehle never estimates damage. Scope B. |
| **Evidence** | `EvidenceItem`: the B version holds the alert, the field plan hash, the observation and the review. Photos with SHA-256, upload time and a "location withheld" default are Scope C. |
| **Salvage recommendations** | Scope C. Comparison only; the farmer decides. The text says "estimates using placeholder prices". |
| **Claims** | **Not built.** The record is called "Evidence record". There is a link-out text "Report to your insurer / PMFBY through official channels", and no helpline number unless T4.0 verifies one. |
| **Required evidence** | A checklist derived from the verified PMFBY source (T4.0). If unverified, a generic list: date and time, field, crop, stage, area, what you saw, who you told. |
| **Photos / notes / timestamps / stage / area** | Notes, timestamps (server), stage and area are in B. Photos are in C. |
| **Review** | The coordinator marks accepted or needs-more. Audit event. |
| **Labelling unsupported claims** | Any value without a source shows a "Placeholder" badge. Any insurer fact without a T4.0 source shows "Unverified". |
| **Privacy** | No Aadhaar, bank, phone or geolocation. Contact details are stripped (`strip_contact_details`). The print view shows farmer ID, not name, if D8 says so. |
| **Frontend** | Morning-after card on the Report screen and a print view (§10). |
| **Link to the original alert** | `alert_id` (A07 for F07) and `field_plan_hash` at the last tick. |
| **Testing** | SC-T1 to SC-T8 (§13). |

---

## 10. Frontend experience

**Routes/tabs** (`replayConfig.js` `TABS`, no router):

| Tab id | Label | Status |
|---|---|---|
| overview | Overview | exists; B adds one line |
| forecast | Forecast & cutoffs | exists; unchanged |
| **fields** | **Field plan** | **new (A)** |
| farmer | Farmer phone | exists; B adds a schedule line for F07 |
| community | Community | exists; B adds "run not confirmed" items |
| dispatch | Dispatch | exists; unchanged |
| report | Dawn report | exists; B adds a field-plan line and the morning-after card |

**Field plan screen sections (top to bottom):**
1. `PageHeader`: "Field plan · Sita's farm (simulated)", with the tick chip.
2. A notice banner: "Simulated fields. Pooling, value and cost figures are placeholders."
3. Field chips A / B / C, each with a mini status ("window 01:00–04:00" or "no window").
4. `FieldNightChart` (hero), with a "Show as table" toggle.
5. `ScheduleCard`: start, stop, hours vs naive, fuel estimate, and the stop-rule note.
6. `TriagePlanCard`: ranked `<ol>`, `ResourceBar` for crew and pump, skipped fields with reasons, the "Why not greedy?" disclosure, and +1 crew / +1 pump buttons.
7. A conservative toggle (`role="switch"`).
8. An assumptions list from `assumptions[]`.

**Morning-after (Scope B):** a card on the Report screen with a form: field, damage class radio group, area slider with a numeric field, note, and optional thermometer minimum. Then submit, then a confirmation with "Print record".

**Coordinator review (Scope B):** in Community's attention list, items "Field A record awaiting review" with Accept / Needs more.

**Farmer and mobile flow:**
- On phones, Field plan stacks to one column.
- The chart width follows the container, and the table fallback is shown by default under 400 px.
- Bottom-bar label "Fields".

**Replay integration:** reads `tickIndex` from `App.jsx` state like other screens, refetches on tick change, and uses the shared `?at=&tab=` deep link.

**States:**
- Loading: the existing skeleton primitive.
- Empty: before 21:00.
- Error: retry plus "other screens still work".
- Offline: uses the existing `serviceNotice.js` banner.
- Stale: shows `forecast_fetched_at` age.

**Accessibility:**
- Axe clean.
- Visible focus.
- The chart has a text alternative.
- The window is not shown by colour only.
- Buttons have names.
- Live region for "Plan updated".

**Responsive:** 360 px, 768 px (tablet project) and desktop.

**Demo mode:** a story beat at 00:00 focusing `fields`. The presenter rail cue says "Regional says safe; low field crosses at 01:00".

---

## 11. Backend and API plan

**New entities (Scope A, computed, not stored):** FieldPlan (Field, FrostWindow, RunSchedule, TriagePlan).
**New entities (Scope B, stored):** FreezeObservation, DamageAssessment, CoordinatorReview, AuditEvent, and plan approval.

### 11.1 `GET /v1/runs/{run_id}/field-plan` (Scope A, new, non-breaking)

- **Auth:**
  - Coordinator: any farm, overrides allowed.
  - Farmer: own farm only (`caller.actor_id == farm.farmer_id`), no overrides, otherwise 403.
  - Volunteer: 403.
- **Query:**
  - `as_of` (ISO, optional; defaults to the run clock)
  - `conservative` (true/false)
  - `crew_hours`, `pump_hours` (integers 0–24, coordinator only)
  - `exclude` (comma-separated field IDs, B)
  - `force` (`A:cover`, B)

**Response 200 (shape; values illustrative until T3.4 pins them):**

```json
{
  "status": "ok",
  "simulated": true,
  "farm_id": "farm-F07",
  "as_of": "2026-01-15T00:00:00+05:30",
  "forecast_fetched_at": "2026-01-15T00:00:00+05:30",
  "conservative": false,
  "fields": [
    {
      "field_id": "A", "crop": "potato", "stage": "green_foliage", "position": "low",
      "t_crit_c": 0.0, "t_crit_is_placeholder": false, "margin_c": 0.0,
      "hourly": [{"hour": "2026-01-15T01:00:00+05:30", "air_c": 3.8, "radiative_c": 1.5, "pooling_c": 1.4, "field_c": 0.9, "interpolated": true}],
      "score_pm": 667, "score_text": "2 of 3 models",
      "windows": [{"from": "2026-01-15T02:00:00+05:30", "to": "2026-01-15T05:00:00+05:30"}],
      "run": {"action": "irrigate", "start": "...", "stop": "...", "hours": 5, "min_run_h": 2, "stop_rule_note": "..."},
      "naive_hours": 10, "fuel_saved_l_estimate": 10, "fuel_saved_inr_estimate": 900
    }
  ],
  "plan": {
    "solver": "exact-enumeration", "combinations_checked": 27,
    "resources": {"crew_hours": 6, "pump_hours": 3},
    "chosen": [{"field_id": "A", "action": "cover", "benefit_inr": 27300, "crew_h": 4, "pump_h": 0, "why": "..."}],
    "skipped": [{"field_id": "B", "reason": "no_resources", "why": "..."}],
    "total_benefit_inr": 27300,
    "greedy": {"chosen": [{"field_id": "A", "action": "irrigate"}], "total_benefit_inr": 17600},
    "sensitivity": {"extra_crew_hour_gain_inr": 10650, "extra_pump_hour_gain_inr": 950}
  },
  "assumptions": ["Pooling d_max and w0 are demo placeholders", "Hourly values are interpolated between forecast hours", "Benefit uses model agreement, not probability", "Values, costs and effectiveness are placeholders"],
  "inputs_hash": "sha256:…"
}
```

The plan numbers above are the guide example. Real pinned values come from the fixture in T3.4.

- **Before the first capture:** `200 {"status":"no_forecast","simulated":true,"as_of":"…20:59…"}`.
- **Errors:**
  - 400 `INVALID_INPUT`: bad `as_of`, hours out of range, unknown field in `exclude`, n > 10.
  - 403 `FORBIDDEN`.
  - 404 `NOT_FOUND`: run.
  - 410/404 `REPLAY_EXPIRED`: the existing lost-run behaviour.
- **Idempotency:** GET, pure.
- **Audit:** none for reads. A log line uses the existing `safe_log_payload`.
- **Replay:** captures with `fetched_at ≤ as_of` only.
- **Storage:** none in Scope A. Hosted may cache by `inputs_hash` later.

### 11.2 Scope B write routes (new, non-breaking)

| Method & path | Role | Body | Response | Notes |
|---|---|---|---|---|
| `PUT /v1/runs/{id}/field-plan/approval` | coordinator | `{inputs_hash, decision: "approved", note?}` | 200 `{approval_id, approved_at}` | 409 `PLAN_CHANGED` if the hash is not current |
| `PUT /v1/runs/{id}/fields/{field_id}/run-confirmation` | farmer (own) | `{action, started_at?}` | 200 | Server time from the run clock, like `confirm_alert` |
| `POST /v1/runs/{id}/fields/{field_id}/observations` | farmer (own) | `{idempotency_key, damage_class, area_fraction_pm, note, min_temp_c?}` | 201 / 200 duplicate | 400 on validation |
| `GET /v1/runs/{id}/evidence?field_id=` | farmer (own), coordinator | — | 200 record | Contact data stripped |
| `PUT /v1/runs/{id}/evidence/{obs_id}/review` | coordinator | `{decision: "accepted"\|"needs_more", note?}` | 200 | Audit event |

**Request example (observation):**
```json
{"idempotency_key": "F07#A#2026-01-15", "damage_class": "moderate", "area_fraction_pm": 400, "note": "Leaves darkened on low side", "min_temp_c": -1.0}
```

**Conflicts:**
- Approval against an outdated hash → 409 `PLAN_CHANGED`.
- A duplicate observation key with a different body → 409 `IDEMPOTENCY_MISMATCH`.

**Storage:**
- Lite: new collections on the `Run` object (`_collection(run, "observations")`).
- Moto/hosted DynamoDB: the existing table with new sort-key prefixes `OBS#`, `REVIEW#`, `AUDIT#` and `APPROVAL#`. Integers only.
- **No schema migration, and no breaking changes to existing routes.**

---

## 12. Data models

The legend for the "Simulated vs production-ready" column:
- **S** = simulated / placeholder now
- **P** = shape is production-ready but the values need validation

| Model | id | Required | Optional | Status lifecycle | Relationships | Validation | S/P |
|---|---|---|---|---|---|---|---|
| **Field** | `field_id` ("A") | farm_id, crop, stage, position, depression, area_acres, value_inr, allowed_actions | elevation_m, name | static | Farm 1–n Field; Field → CropRule | depression 0..1; crop in crops.json; value int ≥ 0 | S |
| **Crop cycle** | `cycle_id` | field_id, crop, stage, season | sowing_date | planned → growing → harvested | Field 1–n CropCycle | stage valid for crop | S (Scope C; A uses field.crop/stage) |
| **Field priority** | `field_id`+`as_of` | score_pm, rank, reason | — | computed | from FrostWindow + TriagePlan | 0..1000 | S |
| **Frost window** | `field_id`+`as_of`+`margin` | from, to, t_crit_c, margin_c | min_field_c | computed | Field 1–n FrostWindow | from < to; on the hour | S |
| **Protection action** | `action` ("irrigate") | effectiveness_pm, lead_h, buffer_h, min_run_h, rate_l_per_h, stop_rule_note, source | — | static | ActionOption per field | lead/buffer 0..3; eff 1..1000 | S |
| **Fuel/resource allocation** | `farm_id`+`as_of` | crew_hours, pump_hours, used_crew, used_pump | fuel_l_estimate | computed | TriagePlan 1–1 | used ≤ available | S |
| **Action schedule** | `field_id`+`action` | start, stop, hours, naive_hours | confirmed_at, completed_at (B) | suggested → confirmed → completed / missed | FrostWindow → ActionSchedule | start < stop; hours ≥ min_run_h | P shape |
| **Freeze observation** | `obs_id` | run_id, field_id, observed_at (server), idempotency_key | min_temp_c, note | submitted → reviewed | Field 1–n Obs; Obs → Alert | min_temp −15..15; note ≤ 500 | P shape (B) |
| **Damage assessment** | `obs_id` (same record) | damage_class | area_fraction_pm | submitted → reviewed | — | class enum; 0..1000 | P shape (B) |
| **Evidence item** | `item_id` | kind (alert/plan/observation/photo), ref, recorded_at | sha256 (C) | recorded | ClaimPackage 1–n | ref exists | P shape |
| **Salvage recommendation** | `field_id`+`obs_id` | options[{name, expected_inr}], break_even_q_pm | — | computed | Obs → Salvage | ints | S (C) |
| **Claim package** (evidence record) | `record_id` | field_id, alert_id, plan_hash, items[], generated_at, disclaimer | — | draft → reviewed | 1 per field per night | disclaimer present | S (B print view) |
| **Coordinator review** | `review_id` | target (plan/obs), decision, reviewer_id, at | note | single latest + audit history | → Obs / plan | decision enum | P shape (B) |
| **Audit event** | `event_id` | run_id, actor_role, actor_id, action, target, at | detail | append-only | many → Run | no contact data | P shape (B) |

**Example JSON:**

```json
// Field
{"field_id": "A", "farm_id": "farm-F07", "crop": "potato", "stage": "green_foliage", "position": "low", "depression": 1.0, "area_acres": 1.0, "value_inr": 60000, "allowed_actions": ["irrigate", "cover"], "placeholder": true}

// Protection action
{"action": "irrigate", "effectiveness_pm": 500, "lead_h": 1, "buffer_h": 1, "min_run_h": 2, "rate_l_per_h": 2, "stop_rule_note": "Follow local extension guidance before stopping.", "source": "placeholder"}

// Frost window
{"field_id": "A", "as_of": "2026-01-15T00:00:00+05:30", "margin_c": 0.0, "from": "2026-01-15T01:00:00+05:30", "to": "2026-01-15T04:00:00+05:30", "t_crit_c": 0.0}

// Action schedule
{"field_id": "A", "action": "irrigate", "start": "2026-01-15T00:00:00+05:30", "stop": "2026-01-15T05:00:00+05:30", "hours": 5, "naive_hours": 10, "status": "suggested"}

// Freeze observation + damage assessment
{"obs_id": "OBS-F07-A-20260115", "run_id": "…", "field_id": "A", "alert_id": "A07", "observed_at": "2026-01-15T08:00:00+05:30", "damage_class": "moderate", "area_fraction_pm": 400, "note": "…", "status": "submitted", "simulated": true}

// Coordinator review
{"review_id": "REV-1", "target": "OBS-F07-A-20260115", "decision": "accepted", "reviewer_id": "C1", "at": "2026-01-15T08:15:00+05:30"}

// Audit event
{"event_id": "AUD-0007", "run_id": "…", "actor_role": "coordinator", "actor_id": "C1", "action": "review.accepted", "target": "OBS-F07-A-20260115", "at": "2026-01-15T08:15:00+05:30"}

// Claim package (evidence record)
{"record_id": "REC-F07-A-20260115", "field_id": "A", "alert_id": "A07", "plan_hash": "sha256:…", "items": [{"kind": "alert", "ref": "A07"}, {"kind": "plan", "ref": "sha256:…"}, {"kind": "observation", "ref": "OBS-F07-A-20260115"}], "generated_at": "…", "disclaimer": "Simulated record. Not a claim and not a loss assessment. It does not replace your official report.", "simulated": true}
```

---

## 13. Testing strategy

**Locations:**
- Backend unit: `backend/tests/test_frost_window.py`, `test_triage.py`, `test_field_plan.py`, `test_fields_fixture.py`, `test_evidence.py` (B).
- Backend integration: `backend/integration/test_local_api.py` (append).
- Frontend: `frontend/tests/fieldPlan.test.js`.
- E2E: `frontend/e2e/golden.spec.js` (append).

| ID | Test | Input | Expected | Why |
|---|---|---|---|---|
| TR-T1 | exact_guide_example | Guide fields, 6 crew / 3 pump | cover A, ₹27,300 | Anchors the solver to a hand-checked case |
| TR-T2 | greedy_guide_example | same | irrigate A, ₹17,600; gap ₹9,700 | Proves the exact search matters |
| TR-T3 | sensitivity_corrected | same | +₹10,650 crew, +₹950 pump | Catches the guide's error |
| TR-T4 | resource_sweep | crew 7, 8, 9, 10 | 37,950 / 37,950 / 43,300 / 43,300 | Constraint handling |
| TR-T5 | tie_break_deterministic | Two fields with identical values | Lower field ID chosen, same output on 100 runs | Determinism |
| TR-T6 | every_field_accounted | Any input | Each field is in chosen XOR skipped | Explanation completeness |
| TR-T7 | no_window_skipped | A field with an empty window | `no_window`, benefit 0 | Never protect a field with no estimated frost |
| TR-T8 | too_many_fields_rejected | 11 fields | ValueError → 400 | Bounded runtime |
| TR-T9 | integers_only | Any | All money and score fields are `int` | DynamoDB float safety |
| FW-T1 | guide_window | Guide temps, T_crit −1.5 | One window 01–03; run 00:00–05:00; 5 h; 10 L; ₹900 | Anchors the guide example |
| FW-T2 | conservative_never_shorter | All fixture fields × ticks | run(conservative) ⊇ run(expected) | Safety rule |
| FW-T3 | merge_single_warm_hour | Frost at 01, 03 | One window 01–03 | No stop-start |
| FW-T4 | no_merge_two_warm_hours | Frost at 01, 04 | Two windows | Merge is bounded |
| FW-T5 | pooling_zero_windy | wind ≥ w0 | pooling 0 | Physics sanity |
| FW-T6 | pooling_zero_overcast | cloud 100 | pooling 0 | Physics sanity |
| FW-T7 | midnight_crossing | Window 23:00–01:00 | Correct ISO times, 4 h run | Off-by-one at midnight |
| FW-T8 | min_run_enforced | 1 h window, min_run 2 | Run ≥ 2 h | Never shorten below guidance |
| FW-T9 | wheat_min_exposure | 1 h dip below −1.1 | No window | Reuses the existing 2 h rule |
| FW-T10 | no_frost_message | Warm field | windows [], run null, "No action needed" | Clear empty state |
| FP-T1 | forecast_update_00 | as_of 21:15 vs 00:00 | Score uses 3 vs 4 models; diff listed | Forecast updates |
| FP-T2 | replay_forward | Ticks in order | Plan stable within a capture; changes only at 00:00 and 03:00 | Replay semantics |
| FP-T3 | replay_backward_scrub | 03:00 then 21:15 | 21:15 body byte-identical to the first 21:15 call | Determinism on scrub |
| FP-T4 | before_first_capture | 20:59 | `no_forecast` | Empty state |
| FP-T5 | expired_start | as_of after start | `start_passed: true` | Expired actions |
| FP-T6 | goldens_unchanged | Existing suites | Same counts, same golden text | Preserve features |
| API-T1 | field_plan_validation | crew_hours = −1, "x", 25 | 400 INVALID_INPUT | API validation |
| API-T2 | field_plan_permissions | Farmer F08 asks for farm-F07; volunteer asks | 403 | Permission errors |
| API-T3 | farmer_cannot_override | Farmer passes crew_hours | 403 | Overrides are coordinator-only |
| API-T4 | lite_vs_moto_parity | Same run and as_of | Identical JSON | Three backends agree |
| SC-T1 | observation_create | Valid body | 201, audit event | Claim/record creation |
| SC-T2 | duplicate_submission | Same key and body twice | 200, same obs_id | Idempotency |
| SC-T3 | duplicate_key_diff_body | Same key, new body | 409 | Idempotency safety |
| SC-T4 | evidence_validation | note 501 characters, class "bad", min_temp 40 | 400 each | Evidence validation |
| SC-T5 | review_coordinator_only | Farmer reviews | 403 | Coordinator approval |
| SC-T6 | approval_stale_hash | Old hash | 409 PLAN_CHANGED | Conflict handling |
| SC-T7 | no_contact_data | GET evidence | No phone, name or contact keys | Privacy |
| SC-T8 | disclaimer_present | GET evidence and print view | Disclaimer text present | Not presented as a claim |
| UI-T1 | fieldPlan.formatSchedule | {start, stop, hours} | "Start 00:00, stop 05:00 · 5 h instead of 10 h (estimate)" | Copy correctness |
| UI-T2 | linkedView fields | `?tab=fields&at=00:00` | {tab: fields, tickIndex: 4} | Deep links |
| UI-T3 | story 8 beats | story.js | 8 beats, the new beat focuses `fields` | Presenter flow |
| E2E-T1 | field plan flow (desktop) | Open tab at 00:00 | Window text, schedule, +1 crew changes the plan | Frontend flow |
| E2E-T2 | field plan flow @phone | Pixel 7 | Same, table fallback visible | Mobile |
| E2E-T3 | axe fields | Tab | 0 violations | Accessibility |
| E2E-T4 | api down | Stop the API mid-flow | Error banner, retry works after restart | Error recovery |

---

## 14. Hackathon demo plan

### 14.1 Full story (4 min 30 s)

**Starting state:** hosted or local site, Reset demo, tick 21:15, Overview tab.

| Time | Replay | Screen | Action | Narration (short) | What judges notice |
|---|---|---|---|---|---|
| 0:00–0:30 | 21:15 | Overview | none | "One cold night in a simulated Agra block. Three decisions before dawn." | Story frame, simulated label |
| 0:30–1:00 | 21:15 | Forecast | Show the cutoff ladder | "Model agreement, not probability. The farmer cutoff is lowest, so the farmer gets told first." | Honest scoring |
| 1:00–2:00 | 00:00 | **Field plan** | Field A chart | "The regional line never crosses zero. Sita's low field does, from about 01:00. The shaded band is the estimated window." | **Why hyperlocal matters** |
| | | | Schedule card | "Run the pump from 00:00 to 05:00, not all night: about half the fuel. Placeholder rates." | Concrete, labelled saving |
| | | | Toggle conservative | "When models disagree, the window widens. It never shortens." | Safety rule |
| 2:00–2:40 | 00:00 | Field plan | Plan card, "Why not greedy?", +1 crew | "Six crew hours, three pump hours. The exact search covers field A for ₹27,300 of placeholder benefit. A greedy rule would irrigate and get ₹17,600. One more crew hour adds field B." | **Optimizer depth** |
| 2:40–3:10 | 21:15 | Farmer phone | Done | "Sita taps Done: 0 of 8 → 1 of 8." | Existing loop works |
| 3:10–3:50 | 03:00 | Dispatch | Race | "Isha and Kabir both try B1; the conditional write lets only one win; Kabir is rerouted to B2." | Transaction proof |
| 3:50–4:30 | 05:00 | Dawn report | Read | "1 of 8 confirmed, 1 of 3 reserved. Every number is simulated and every decision is in the log." | Auditability |

**How the freeze is simulated:** it is never shown as an event. The chart's window is an *estimate* from a placeholder snapshot, and the narration says so.

**Salvage and claim:** not in the main demo. If Scope B is built, add 15 s at the end: "In the morning Sita records damage on field A; the coordinator reviews it; the printable record links back to alert A07 — and says it is not a claim."

**Auditability and human review:**
- The `inputs_hash` is visible in the assumptions panel.
- The coordinator approval (B) and the existing alert log.

**Recovery:**

| Failure | Recovery |
|---|---|
| Audio fails | Narrate live; the Polly clip is optional |
| Hosted API fails | Switch to local (`npm run dev` + Moto API), which is already open in a second tab |
| Browser fails | Play `content/Pehle-demo.mp4` plus a 30 s Field plan screen recording made on Saturday night |
| Field plan errors | Skip to Farmer phone; the rest of the story is unaffected |

### 14.2 Short fallback demo (90 s)

1. Field plan at 00:00: chart, schedule and conservative toggle (40 s).
2. Plan card exact vs greedy (25 s).
3. Dispatch race at 03:00 (25 s).

---

## 15. Scope options

| | **Scope A: hackathon-critical MVP** | **Scope B: strong and complete** | **Scope C: post-hackathon** |
|---|---|---|---|
| **Includes** | T0.1–T0.3, T1.1–T1.4, T2.1–T2.5, T3.1–T3.5, T5.1–T5.5, T6.1, T6.2, T6.4, T7.1–T7.4, T8.1–T8.3 (T6.3 if D6) | A + T4.0–T4.3, T5.6–T5.8, approval and run-confirmation routes, overrides | B + T4.4–T4.6, robustness band, fuel cap, crop cycles, real calibration, terrain, Polly schedule audio, live Open-Meteo |
| **Excludes** | All writes, salvage, evidence, photos, overrides, phone line | Salvage maths, photos, PDF, vision | — |
| **Effort** | ≈ 32–36 dev-h (≈ 12 h per person across 3 people) | ≈ 55–65 dev-h | Weeks |
| **Main risks** | Phone bottom-bar crowding; pinning golden values; hosted redeploy access | Write-route parity across 3 backends; new tick; form accessibility; insurance wording | Legal, privacy, data validation |
| **Demo quality** | Strong: one new "aha" (chart + exact vs greedy) inside the existing story | Stronger closure, but a longer demo and dilution | — |
| **Technical quality** | High: pure, tested, read-only, no new dependencies | Medium-high: more surface, more ways to break | — |

**Recommendation: Scope A.** It adds the two strongest ideas as one read-only pipeline, keeps every existing feature and golden intact, and fits the time with a buffer. Start any Scope B item only if the Sat 20:00 checkpoint is green. If you do, take T5.6 (one-liners) and the approval route first, and **not** the evidence record.

---

## 16. Risks and decisions

| # | Area | Risk | Sev. | Like. | Mitigation | Fallback |
|---|---|---|---|---|---|---|
| R1 | Too many features | Three modules in 40 h break the finished submission | High | High | Scope A only; feature branch; Sat 20:00 go/no-go | Ship `main` as it is today; present Field plan as a roadmap slide |
| R2 | Technical | New route diverges between lite and Moto backends | Med | Med | API-T4 parity test; shared pure engine | Lite-only and hosted-only, documented |
| R3 | Technical | The interpolated hourly curve misleads | Med | Med | "Interpolated" flag and label; table shows which rows | Show only the 4 real points with step shading |
| R4 | Technical | Bottom bar with 7 tabs overflows at 360 px | Med | Med | Test at 360 px; shorter labels | Put Field plan inside the Forecast screen as a section (D3) |
| R5 | Product | Pitch dilution (fourth act after dawn) | Med | High if salvage is added | Keep salvage out of A | Roadmap slide |
| R6 | Data | Placeholder values read as real | High | Med | Badges, `assumptions[]`, notice banner, docs | Remove ₹ figures and show hours only |
| R7 | Agronomic | Wrong advice (for example stopping sprinklers early; midnight irrigation disputed) | High | Med | Never shorten; stop-rule note; "ask your extension adviser" | Show the window only, no run advice |
| R8 | Agronomic | Pooling parameters invented | Med | Certain | Placeholders plus a calibration roadmap | Set pooling to 0 and show only the radiative adjustment |
| R9 | Claim/legal | Seen as an insurance claim tool or promise | High | Med if B/C | Wording rules §9; T4.0 verification | Do not build SC |
| R10 | Privacy | Photos, location and IDs in the evidence | High | Low (A/B) | None collected in A/B | — |
| R11 | UX | Too much on one screen | Med | Med | Chips per field; disclosures; chart first | Hide the greedy comparison by default |
| R12 | Demo | Video no longer shows the latest product | Med | Certain if A ships | D6: re-record the Field plan segment or append 30 s | Keep the existing video and add screenshots in the README |
| R13 | AWS/deployment | Redeploy needs keys held by a teammate; possible charges | Med | Med | Teammate runs `scripts/aws-direct.sh`; free-tier services only | Local-only Field plan, stated in the README |
| R14 | AI | Pressure to add a vision model or LLM for marketing | Med | Med | Not in A/B; explained in §3.3 | — |
| R15 | Novelty | "First smallholder tool…" claim unverified | Low | Med | Do not claim novelty | — |

---

## 17. Final implementation order

### 17.1 Product direction
One cold night, three decisions before dawn. The coordinator's middle decision gains a field-level layer: *which field, which action, and when*. Nothing is removed.

### 17.2 Top 15 tasks (in order)
1. T0.1 Baseline and branch
2. T0.2 Decisions D1–D9
3. T1.1 `fields.demo.json`
4. T1.2 Domain dataclasses
5. T1.4 Hourly interpolation
6. T3.1 Field temperature
7. T3.2 Windows and schedule (FW-T1 first)
8. T2.1 Exact solver (TR-T1 first)
9. T2.2–T2.4 Greedy, reasons, sensitivity
10. T3.3 Conservative margin and score
11. T3.4 Pipeline `build_field_plan`, with golden values pinned
12. T6.1 Route in `api_service.py` and `local_api.py`
13. T5.1–T5.4 Tab, client, chart, screen
14. T7.1–T7.3 Playwright, axe, full regression
15. T8.1–T8.3 Docs and wording audit

### 17.3 Dependencies
- T1.1 → T1.2 → (T1.4, T3.1, T2.1).
- T3.2 + T3.3 + T2.x → T3.4 → T6.1 → T5.2–T5.4 → T7.1.
- T5.1 depends only on D3.

### 17.4 Parallel tasks (three people)

| Person | Track |
|---|---|
| Person 1 (backend engine) | T1.4, T3.1–T3.3, T3.5 |
| Person 2 (solver + API) | T2.1–T2.5, then T3.4, T6.1, T6.2 |
| Person 3 (frontend) | T5.1, then T5.3 against a mocked response from §11.1, then T5.4 and T5.5; then T7.1 and T7.2 |

### 17.5 Do not start late
- **After Sat 18:00 IST:** T6.1 (backend parity) and the hosted redeploy (T6.3).
- **After Sat 20:00 IST:** any Scope B item.
- **After Sun 09:00 IST:** any change to golden text or story beats.

### 17.6 Milestones

| When (IST) | Checkpoint | Pass condition |
|---|---|---|
| Fri 23:00 | Engine | FW-T1, TR-T1–T4 green |
| Sat 13:00 | Pipeline + API | `GET /field-plan` returns pinned values in lite and Moto |
| Sat 20:00 | **Go/no-go** | Field plan screen works at all ticks; all old suites green. If not → ship `main` as is and keep the branch for later |
| Sun 10:00 | Release candidate | All suites green; docs done; demo rehearsed twice |
| Sun 12:00 | **Feature freeze** | PR merged to `main` (with user approval), or not merged |

### 17.7 Feature freeze point
Sun 20 Dec 12:00 IST. After that only copy, doc and README changes are allowed, plus fixes to failing tests.

### 17.8 Ready for demo
- The Field plan screen renders at 20:59 (empty), 21:15, 00:00, 03:00 and 05:00.
- The numbers match the pinned tests.
- The conservative toggle and +1 crew work.
- Every placeholder is labelled.
- The existing golden story is unchanged.
- The demo has been rehearsed with the §14 recovery steps.

### 17.9 Ready for submission
- All four suites green, with counts recorded.
- PR merged into `main` with user approval.
- README and `docs/field-plan.md` updated.
- The wording audit (T8.3) is clean.
- The hosted site is redeployed **or** the README says Field plan is local-only.
- The video decision (D6) is executed.
- The checklist is updated without marking any unverified item done.

### 17.10 Decisions needing user approval before coding

| ID | Decision | Recommendation |
|---|---|---|
| D1 | Scope A, B or C? | **A** |
| D2 | Keep the shelter, blanket and volunteer flows despite the triage guide saying to remove them? | **Keep** |
| D3 | Field plan as a new tab (7 tabs) or a section inside Forecast? | **New tab**, falling back to a section if 360 px fails |
| D4 | Demo farm = Sita (F07) with fields A potato / B mustard / C wheat, using the guide's placeholder values? | **Yes**: one farm, reuses the hand-checked numbers |
| D5 | Placeholder parameters: d_max 2.0 °C, w0 10 km/h, depression 1.0/0.4/0.0, conservative margin max(0.5, half spread)? | **Yes**, labelled |
| D6 | After the feature lands: redeploy hosted and re-record or append to the video, or keep the current video and deployment? | **Redeploy if the teammate has access by Sat 18:00; append a 30 s Field plan clip; keep the existing 103 s video** |
| D7 | Post-freeze evidence record: not at all, roadmap slide, or Scope B thin slice (no photos, no PDF)? | **Roadmap slide** |
| D8 | Work on branch `feature/field-plan` with a PR, not directly on `main`? | **Yes** |
| D9 | Allowed to add `?crew_hours=&pump_hours=` what-if overrides (read-only) in Scope A? | **Yes** (needed for the "+1 crew" moment) |

### Decisions log

**Fri 18 Dec 2026:** the user approved the plan and accepted the recommended answer for every decision:

| ID | Decision taken |
|---|---|
| D1 | Scope A |
| D2 | Keep the shelter, blanket and volunteer flows |
| D3 | New Field plan tab, falling back to a Forecast section if 360 px fails |
| D4 | Demo farm Sita (F07) with fields A potato, B mustard, C wheat |
| D5 | Placeholder parameters as listed, labelled on screen |
| D6 | Redeploy if teammate access is available by Sat 18:00; append a 30 s clip; keep the 103 s video |
| D7 | Post-freeze evidence record as a roadmap slide only |
| D8 | Build on branch `feature/field-plan` and merge by PR |
| D9 | Read-only crew/pump what-if overrides allowed |

Scope A delivery, 18 December 2026. The midnight story step follows the shortage so the replay clock moves forward. The later request to push to main supersedes the PR workflow in D8. The original video remains available alongside the extended cut. Post-freeze observations remain a roadmap slide.

# Pehle readiness review

19 December 2026 · Originally reviewed against `06d28cf` on main · Status updated against `b5f8737` (PRs #13, #14, #15 merged)

**Current assessment 8.3/10 · Stretch goal 9.5/10.** Use the extra day on 20 December to make the decision easier to understand and test. Sita’s three fields share one pump. Show how losing two hours of pump access changes what she can finish before frost. That one example makes the scheduling engine, its constraints and the farmer’s control visible in under two minutes.

This is an engineering assessment. The score expresses my judgment of the demo and evidence. It does not predict judging results or establish readiness for real farm decisions.

## Scorecard

| Area | Points | Reason |
|---|---:|---|
| Problem and farmer experience | 1.8 / 2 | Hindi audio, a concrete decision and a morning follow-up. Farmer comprehension still needs observation. |
| Decision engine | 1.8 / 2 | Feasibility checks, strategy comparison and replanning are convincing. Resource edits can lose pump availability. |
| Engineering and AWS | 1.8 / 2 | Reproducible replay, AWS persistence and automated checks. The last release needed a direct Lambda update. |
| Demo and access | 1.6 / 2 | A concise walkthrough exists. The hosted replay expires soon and several recordings compete for attention. |
| Evidence and trust | 1.3 / 2 | Simulation limits are documented. Crop calibration, language review and real-world outcomes remain unproven. |
| **Total** | **8.3 / 10** | |

## One-day implementation plan

Start with Phase 1. Then build the resource comparison and guided walkthrough together. Reserve the final release window for Phase 4. Each checkbox needs a separate commit with its tests or evidence. Leave optional work unchecked if it would displace verification. Keep the [broader backlog](remaining-upgrades.md) for later.

## Phase 1 · Fix existing weaknesses

### 1. Keep the submission usable after expiry

- [ ] Give one teammate responsibility for [the submission](../content/submission.md). Put the [102-second farm walkthrough](../content/Pehle-farm.mp4), demo expiry and [local replay instructions](../README.md) together near the top. Use absolute, publicly accessible links when pasting into the submission form. *(Links, expiry, and local replay instructions added at top of `submission.md`; assigning a teammate still pending.)*
- [ ] Test the video and repository signed out on a second device. Have someone unfamiliar with the project start a fresh replay. Confirm the submission receipt and team eligibility separately.
- [ ] The Sydney demo expires **21 December 2026 at 00:00 IST**. Rehearse using only the recording and repository. After the event, inspect remaining AWS resources and follow the [deployment guide](aws-deploy.md) for cleanup. Expiry alone does not delete infrastructure.

### 2. Preserve the pump schedule after edits

- [x] In [FarmSchedule.jsx](../frontend/src/screens/FarmSchedule.jsx), preserve the full pump interval list when editing unrelated resources. The form currently reads only the first window and submits one. Make replacement of split windows explicit. *(Merged in PR #14, `484d7cf`.)*
- [x] Regression test in the browser. Start with 22:00–07:00, remove 01:00–03:00, change only crew size, save and reload. Expect both windows, seven available hours, zero work during the outage and no duplicate completed tasks. Until fixed, enter resources before simulating a breakdown. *(Passed in real Playwright Chromium against the production build via `frontend/e2e/readiness.spec.js`: both windows preserved, `7 h (420 min)`, zero work overlapping `01:00–03:00`, no duplicate task cards, plus backend/helper tests.)*

### 3. Clarify the financial comparison

- [x] Rename “Net benefit” to “Estimated benefit before diesel” in [the comparison](../frontend/src/screens/FarmCompare.jsx) and use consistent Hindi and print labels. The [solver summary](../backend/src/pehle_engine/farm_options.py) deducts action cost and prices fuel separately. *(Merged in PR #14, `484d7cf`; updated EN, HI, FarmReport, FarmSchedule, and farm_options text.)*
- [x] Test six pump hours at two litres per hour and ₹90 per litre. Fuel should add ₹1,080 to cash spending once. Changing fuel price should leave the before-diesel figure unchanged. Keep every estimate labelled illustrative. *(Merged in PR #14, `484d7cf`; backend + frontend tests passing.)*

### 4. Check messaging and deployment

- [ ] Open WhatsApp and email drafts on a real phone in Hindi and English. Verify crops, timing and demo labels. Offer copyable text when an app is unavailable. Cancelling a draft must never mark a message as delivered. *(Copyable draft fallback + explicit never-marked-delivered note added in `ShareAlert.jsx` and tested in unit + Playwright Chromium checks; real-phone test still pending.)*
- [ ] Diagnose the CloudFormation failure before release. Check the Sydney session, artifact access and change set. Keep the existing demo running during diagnosis. Stay on the Free plan and avoid paid messaging services.

## Phase 2 · Improve decisions

- [x] **First choice — interactive resource comparison.** Extend My field → Compare strategies. Let Sita vary crew hours and pump availability together, then show which field gains or loses a slot and why. Reset must restore the original inputs. Preview must leave the saved plan and completed tasks untouched. *(Merged in PR #13, `46761a2`.)*
- [x] **Decision explanations.** Explain a skipped field in Hindi and English using the binding constraint and the smallest feasible change from the solver. Test a case where extra labour alone cannot help. Use deterministic text by default. Try Amazon Bedrock only if access and zero out-of-pocket cost are confirmed. Reject changed numbers or decisions and fall back on failure. *(Merged in PR #13, `46761a2`; deterministic text + validator/fallback tested. Optional Amazon Bedrock rewrite skipped — no AWS access / zero-cost confirmation.)*

### Optional extensions

| Done | Upgrade | Acceptance test |
|---|---|---|
| [x] | Multi-night planning | Compare two dated forecasts for the same farm. Keep each night’s tasks separate and show missing forecast data explicitly. *(Merged in PR #13, `46761a2`.)* |
| [x] | Persistent offline work | Close the browser offline, reopen the saved plan and reconnect. Sync one completion exactly once. Clear private data on sign-out. *(Merged in PR #13, `46761a2`; unit-tested with simulated reopen/sync/sign-out — manual browser close/reopen check still recommended.)* |
| [x] | Farmer-specific suggestions | Surface a dated observation from the same farm and explain its relevance. With no history, show the baseline plan. Keep crop thresholds unchanged. *(Merged in PR #13, `46761a2`.)* |

## Phase 3 · Make the demo easy to follow

- [ ] **Guided judge walkthrough.** Extend story mode with a short introduction, one pump outage, a revised schedule and the morning review. Include Skip and Restart. Rehearse the full route in under three minutes. *(Code merged in PR #15; automated 9-beat navigation, keyboard arrows, Restart and Skip verified in Playwright Chromium in both `readiness.spec.js` and updated `golden.spec.js`. Human timed speaking rehearsal still pending.)*
- [ ] **Interface polish.** Highlight changed tasks and deadlines with text and restrained transitions. Check keyboard focus, reduced motion and both languages at 360 px. A first-time viewer should be able to explain which field waits. *(Code merged in PR #15; Playwright Chromium passed 360 px EN/HI zero-overflow, Hindi 125% text + `skip-link` focus, `prefers-reduced-motion: reduce`, `axe-core` WCAG 2A/2AA with zero serious/critical violations, and visual screenshot inspection — fixing a 360 px `.fp-hero` moon overlap on this branch. External first-time viewer comprehension check still pending.)*
- [x] **Impact dashboard.** Compare the original and revised plans using fields scheduled, pump hours and estimated cash spending. Reconcile each number with the report. Label simulated inputs and avoid claims about actual crop losses prevented. *(Merged in PR #15, `b5f8737`.)*
- [x] **Presentation.** Update the architecture diagram and slides to distinguish the hosted replay, local live mode and optional services. Match the recording to features available on the submitted build. *(Merged in PR #15, `b5f8737`: [architecture.md](architecture.md) and [slides.md](slides.md) updated with a recording-vs-build alignment table; re-recording `Pehle-farm.mp4` is optional.)*

## Phase 4 · Test, deploy and submit

- [ ] Refresh main, run backend unit and integration tests, frontend tests, the production build and browser regression suite. Record the tested commit and results. Fix release blockers before adding optional work.
- [ ] Redeploy the tested build to Sydney. Verify the public URL, asset contents and Lambda package hash. Check the expiry again and keep the recording accessible independently.
- [ ] Update the final video and write-up, verify links signed out and confirm submission before the team’s 22:00 IST target on 20 December.

- [ ] On a phone, play Hindi audio, open a sharing draft, compare plans, change pump availability, accept a revision and display the morning report. Check that queued work syncs once after reconnecting in the same tab.
- [ ] Show a do-nothing case alongside the frost case. Ask a new viewer which field gets the pump first, which field waits and why. Record misunderstandings and correct the wording.

## Evidence and boundaries

The release run passed 136 backend unit tests, 61 integration tests, 110 frontend tests and three targeted hosted browser checks. The review rechecked main, the Lambda package hash and the hosted home page against the production build. The browser checks exercised drafts and simulated WhatsApp status. No end-to-end provider delivery was verified.

Subsequent PR updates on `main` (`b5f8737`):
- **PR #13 (`46761a2`, Phase 2):** Added interactive resource preview, deterministic EN/HI skipped-field explanations with validator/fallback, multi-night forecast comparison, persistent `localStorage` offline work with deduplicated sync and sign-out clearing, and dated same-farm observation suggestions. Passed 116/116 frontend tests, production build, 12/12 Phase 2 backend tests, and 60/61 integration tests (1 Windows `make` error).
- **PR #14 (`484d7cf`, Phase 1.2 & 1.3):** Preserved split pump windows across unrelated resource edits and renamed benefit labels to “Estimated benefit before diesel” across EN, HI, and print views. Passed 119/119 frontend tests (after merging PR #13), production build, and 27/27 farm-options + Phase 2 backend tests.
- **PR #15 (`b5f8737`, Phase 3):** Extended the guided walkthrough to 9 beats (~2m 25s estimate) with Skip/Restart, added text change badges and 360 px layout polish, added the reconciled impact dashboard, and updated `docs/architecture.md` and `docs/slides.md`. Passed 124/124 frontend tests and production build.
- **Still pending verification:** `live.spec.js` (live-mode E2E), human timed speaking rehearsal, real-phone WhatsApp/email and full-flow checks, external viewer comprehension check, CloudFormation diagnosis, Sydney redeploy/verification, and final submission/cleanup.
- **Latest combined local run (`chore/readiness-submission-and-checks`, based on `21e1404`):**
  - Backend unit tests: **149/150 passed** (only Windows GNU `make` error `test_clean_lambda_package`).
  - Backend integration tests: **60/61 passed** (only Windows GNU `make` error `test_lambda_package_imports_without_moto`).
  - Frontend unit tests: **125/125 passed** (includes new `shareAlert.test.js`).
  - Frontend production build: **succeeded** (`134 modules`; `dist/assets/index-Bxa4KKAe.css 70.02 kB`, `dist/assets/index-Ds96I24k.js 521.63 kB`).
  - Playwright Chromium against production `dist/` (`frontend/e2e/readiness.spec.js`): **5/5 passed** — Phase 1.2 split pump reload + zero outage overlap + no duplicate cards (`11.0s`), Phase 1.4 copyable draft fallback (`7.7s`), Phase 2 interactive preview + EN/HI explanations + multi-night + farm suggestions (`10.5s`), Phase 3 9-beat walkthrough + Restart/Skip + keyboard focus + reduced motion + 360 px EN/HI zero overflow + `axe-core` WCAG + visual screenshots (`15.5s`), and Phase 2 real `/farm-worker.js` cold offline close/reopen across two closes + exact-once `PUT .../done` sync + sign-out private storage wipe (`13.0s`).
  - Playwright Chromium (`frontend/e2e/golden.spec.js`, updated for 9-beat story mode): verified in fresh-server runs — first 10/10 passed (including story keyboard check), targeted 5/5 passed (`field plan`, `saved work`, `compare strategies` + `axe`, `pump outage` + print report, `Hindi 360 px` + 125% text + reduced motion + `skip-link` focus + `axe`), and all 8 `axe-core` WCAG checks passed in the earlier run (running all 25 cumulatively against one Moto DynamoDB table degrades after ~10 seeded runs).

The hosted replay uses simulated farm data. WhatsApp and email open user-reviewed drafts. [Live mode](live-mode.md) is a separate implementation with accounts, farms and email support. The Sydney demo stack does not provide that service. Keep automatic sending off for this submission.

## Release decision

Ship once the critical fixes pass, the walkthrough works on a phone and a reviewer can access the evidence after expiry. Reassess the score using the same five categories and record any remaining gaps. For a field pilot, arrange farmer feedback, fluent Hindi review and local validation of the [crop evidence](crop-evidence.md) first.

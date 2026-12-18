# Pehle upgrade checklist

Updated 18 December 2026 against `7095d07`. Use this as the team's working checklist for the farmer workflow. The alert screens, message generation, delivery and reminders belong to the teammate handling alerts. Coordinate through the existing [farm API](api.md) and test the handoff together.

## What already works

The [recorded walkthrough](../content/Pehle-farm.mp4) shows the Sydney replay. The current build also indicates when offline access is ready.

- [x] Save work hours, one pump's availability, optional cover and diesel limits.
- [x] Check work deadlines and prevent overlapping pump runs. Compare exact and greedy allocations.
- [x] Preview revised tasks before replacing the plan. Preserve completed work and deduct its resource use.
- [x] Play cached Hindi schedules, queue completions offline in the same tab and sync on reconnection.
- [x] Record morning observations, review earlier states and inspect crop references.

## Where to start

Start with **A01**, then A02 and A03. A teammate can develop B01 independently using the existing field data. Prioritize A04 and A05 next. Reserve time for D01–D05 even if some feature work remains open. Treat Phase C as optional, starting with C01 only if model access and credits are confirmed.

Each row describes one commit-sized goal or a feature to split into backend, interface and test commits. Check a box only after its acceptance check passes.

## A · Farm decisions

| Done | ID | Need | Acceptance check |
|---|---|---|---|
| [x] | A01 | Recommended, budget and conservative strategies | On identical inputs, compare the highest estimated net benefit, lowest cost for a selected field-count target and wider temperature margin. Report infeasible targets. Switching previews leaves the active plan intact. |
| [x] | A02 | Combined resource recommendations | Find the smallest useful increase within defined bounds. Show which field becomes feasible and why. Test a case where increasing either resource alone fails. |
| [x] | A03 | Pump failure and resource disruption | Remove an available interval and recalculate unfinished work. Retain completed tasks, prevent conflicts and explain skipped fields. Extend to pump counts, power, water, travel and setup only with explicit inputs. |
| [x] | A04 | Separate live weather view | Keep replay as the default. Show location, provider, capture time, model disagreement and freshness. Demonstrate a mild forecast and a provider outage without mixing live and replay data. |
| [x] | A05 | Financial comparison | Compare no action, overnight irrigation, greedy, recommended and conservative scenarios on the same inputs. Show cost, fuel, work hours, feasibility and estimated net benefit. Reconcile totals with the solver. |

## B · Farmer experience

| Done | ID | Need | Acceptance check |
|---|---|---|---|
| [x] | B01 | Interactive farm map | Label the layout as synthetic. Selecting A, B or C reveals the matching crop, elevation, risk and task. Provide a keyboard-accessible list with equivalent information. |
| [x] | B02 | Temperature and frost timeline | Align air and field estimates, exposure, action windows and replay time. Mark interpolated samples and unknown hours after 5 AM. |
| [x] | B03 | Plan comparison | Explain changes to deadlines, tasks, cost and capacity. Let the farmer keep the prior plan or accept the revision explicitly. |
| [ ] | B04 | Accessibility and onboarding | Test Hindi and English at 360 px, tablet and desktop widths. Check large text, contrast, focus order, reduced motion, offline status and error recovery. Arrange a fluent Hindi review. |
| [x] | B05 | Printable farm report | Export a legible PDF with correct Hindi text, plan revisions, completed work, observations, evidence and simulation labels. Earlier views must exclude later events. |

## C · Optional capabilities

| Done | ID | Need | Acceptance check |
|---|---|---|---|
| [ ] | C01 | Grounded Bedrock explanations | Explain a skipped field in Hindi and English using supplied solver facts. Preserve all numbers and decisions. Fall back to deterministic text on denial, timeout or inconsistent output. |
| [ ] | C02 | Persistent offline app | Reopen a downloaded schedule after closing the browser. Store pending work by farm and run, handle conflicts and prevent duplicate writes. Test sign-out and stale data. |
| [ ] | C03 | Optional morning photographs | Obtain consent, restrict access, support deletion and retain the manual path. Separate visible observations from diagnoses and loss estimates. |
| [ ] | C04 | Multi-night history | Compare at least two nights without mixing farms, runs, simulated examples or actual observations. Show missing inputs explicitly. |
| [ ] | C05 | AWS workflow automation | Verify available credits and permissions first. Demonstrate a bounded ingestion and planning run with retry limits, logs, duplicate protection and shutdown instructions. Leave notification scheduling to the alert owner. |

## D · Release checks

- [ ] **D01 — Integrate teammate work.** Fetch remote branches, review changes together and test the transition from the opened message to My field. Preserve the alert owner's implementation.
- [ ] **D02 — Run regression tests.** Record the commit, build result and unit, integration, frontend and browser counts. Include the one-pump overlap case, stale revision, partial completion, offline reload, sync and 8 AM review.
- [ ] **D03 — Verify deployment.** Check the deployed revision, public access, AWS trace, voice playback, credit balance and expiry. The current demo is configured to stop serving at 00:00 IST on 21 December 2026. Verify resource cleanup separately.
- [ ] **D04 — Review the recording.** Compare the [video](../content/Pehle-farm.mp4) and [script](../content/demo_script.md) with the final build. Re-record changed scenes and verify playback under three minutes.
- [ ] **D05 — Submit and verify.** Check enrollment and event requirements, open all links while signed out, reconcile the [write-up](../content/submission.md) with the demo, and retain the submission receipt.

## Progress on 18 December 2026 (evening, local only, not yet deployed)

- **A01–A05:** read-only `GET /v1/runs/{id}/field-plan/compare` (`backend/src/pehle_engine/farm_options.py`) with strategy cards, resource advice, a pump-outage what-if and the money table under *My field → Compare strategies*. Saved schedules also accept `PUT …/farms/{farm}/outage`, which keeps completed work and replans the rest. A04 is a separate *Live weather check* card on *Weather & danger levels*. It fetches Open-Meteo only when pressed and never touches the replay.
- **B01, B02, B03, B05:**
  - synthetic farm map with a keyboard list;
  - chart marks forecast vs interpolated hours, the replay time and the unknown hours after 5 AM;
  - the replan comparison shows work and pump hours;
  - printable farm report (browser *Save as PDF*), built only from the night as seen at the replay time.
- **B04:** automated part only. A Hindi 360 px test at 125 % text with reduced motion runs axe and the skip-link check. **Blocked:** the fluent Hindi review needs a person.
- **C01–C05:** not started (optional). C01 and C05 need confirmed Bedrock/AWS access and credits.
- **D01:** teammate branches fetched and merged on `main` before this work. **D02:** see the regression counts in the commit for this work. **D03–D05:** need AWS access, the recording and the submission portal, so they stay open.

## Evidence standard

Use [crop references](crop-evidence.md) and [planning assumptions](field-plan.md) when presenting results. Distinguish model agreement from observed frequency, proposed work from completed work and illustrative benefit from measured returns. Keep unsourced thresholds, costs and effectiveness visibly labelled throughout the app, reports and video.

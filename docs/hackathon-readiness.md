# Pehle readiness review

19 December 2026 · Reviewed against `06d28cf` on main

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

- [ ] Give one teammate responsibility for [the submission](../content/submission.md). Put the [102-second farm walkthrough](../content/Pehle-farm.mp4), demo expiry and [local replay instructions](../README.md) together near the top. Use absolute, publicly accessible links when pasting into the submission form.
- [ ] Test the video and repository signed out on a second device. Have someone unfamiliar with the project start a fresh replay. Confirm the submission receipt and team eligibility separately.
- [ ] The Sydney demo expires **21 December 2026 at 00:00 IST**. Rehearse using only the recording and repository. After the event, inspect remaining AWS resources and follow the [deployment guide](aws-deploy.md) for cleanup. Expiry alone does not delete infrastructure.

### 2. Preserve the pump schedule after edits

- [ ] In [FarmSchedule.jsx](../frontend/src/screens/FarmSchedule.jsx), preserve the full pump interval list when editing unrelated resources. The form currently reads only the first window and submits one. Make replacement of split windows explicit.
- [ ] Regression test in the browser. Start with 22:00–07:00, remove 01:00–03:00, change only crew size, save and reload. Expect both windows, seven available hours, zero work during the outage and no duplicate completed tasks. Until fixed, enter resources before simulating a breakdown.

### 3. Clarify the financial comparison

- [ ] Rename “Net benefit” to “Estimated benefit before diesel” in [the comparison](../frontend/src/screens/FarmCompare.jsx) and use consistent Hindi and print labels. The [solver summary](../backend/src/pehle_engine/farm_options.py) deducts action cost and prices fuel separately.
- [ ] Test six pump hours at two litres per hour and ₹90 per litre. Fuel should add ₹1,080 to cash spending once. Changing fuel price should leave the before-diesel figure unchanged. Keep every estimate labelled illustrative.

### 4. Check messaging and deployment

- [ ] Open WhatsApp and email drafts on a real phone in Hindi and English. Verify crops, timing and demo labels. Offer copyable text when an app is unavailable. Cancelling a draft must never mark a message as delivered.
- [ ] Diagnose the CloudFormation failure before release. Check the Sydney session, artifact access and change set. Keep the existing demo running during diagnosis. Stay on the Free plan and avoid paid messaging services.

## Phase 2 · Improve decisions

- [ ] **First choice — interactive resource comparison.** Extend My field → Compare strategies. Let Sita vary crew hours and pump availability together, then show which field gains or loses a slot and why. Reset must restore the original inputs. Preview must leave the saved plan and completed tasks untouched.
- [ ] **Decision explanations.** Explain a skipped field in Hindi and English using the binding constraint and the smallest feasible change from the solver. Test a case where extra labour alone cannot help. Use deterministic text by default. Try Amazon Bedrock only if access and zero out-of-pocket cost are confirmed. Reject changed numbers or decisions and fall back on failure.

### Optional extensions

| Done | Upgrade | Acceptance test |
|---|---|---|
| [ ] | Multi-night planning | Compare two dated forecasts for the same farm. Keep each night’s tasks separate and show missing forecast data explicitly. |
| [ ] | Persistent offline work | Close the browser offline, reopen the saved plan and reconnect. Sync one completion exactly once. Clear private data on sign-out. |
| [ ] | Farmer-specific suggestions | Surface a dated observation from the same farm and explain its relevance. With no history, show the baseline plan. Keep crop thresholds unchanged. |

## Phase 3 · Make the demo easy to follow

- [ ] **Guided judge walkthrough.** Extend story mode with a short introduction, one pump outage, a revised schedule and the morning review. Include Skip and Restart. Rehearse the full route in under three minutes.
- [ ] **Interface polish.** Highlight changed tasks and deadlines with text and restrained transitions. Check keyboard focus, reduced motion and both languages at 360 px. A first-time viewer should be able to explain which field waits.
- [ ] **Impact dashboard.** Compare the original and revised plans using fields scheduled, pump hours and estimated cash spending. Reconcile each number with the report. Label simulated inputs and avoid claims about actual crop losses prevented.
- [ ] **Presentation.** Update the architecture diagram and slides to distinguish the hosted replay, local live mode and optional services. Match the recording to features available on the submitted build.

## Phase 4 · Test, deploy and submit

- [ ] Refresh main, run backend unit and integration tests, frontend tests, the production build and browser regression suite. Record the tested commit and results. Fix release blockers before adding optional work.
- [ ] Redeploy the tested build to Sydney. Verify the public URL, asset contents and Lambda package hash. Check the expiry again and keep the recording accessible independently.
- [ ] Update the final video and write-up, verify links signed out and confirm submission before the team’s 22:00 IST target on 20 December.

- [ ] On a phone, play Hindi audio, open a sharing draft, compare plans, change pump availability, accept a revision and display the morning report. Check that queued work syncs once after reconnecting in the same tab.
- [ ] Show a do-nothing case alongside the frost case. Ask a new viewer which field gets the pump first, which field waits and why. Record misunderstandings and correct the wording.

## Evidence and boundaries

The release run passed 136 backend unit tests, 61 integration tests, 110 frontend tests and three targeted hosted browser checks. The review rechecked main, the Lambda package hash and the hosted home page against the production build. The browser checks exercised drafts and simulated WhatsApp status. No end-to-end provider delivery was verified.

The hosted replay uses simulated farm data. WhatsApp and email open user-reviewed drafts. [Live mode](live-mode.md) is a separate implementation with accounts, farms and email support. The Sydney demo stack does not provide that service. Keep automatic sending off for this submission.

## Release decision

Ship once the critical fixes pass, the walkthrough works on a phone and a reviewer can access the evidence after expiry. Reassess the score using the same five categories and record any remaining gaps. For a field pilot, arrange farmer feedback, fluent Hindi review and local validation of the [crop evidence](crop-evidence.md) first.

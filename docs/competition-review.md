# Winter Hacks competition review

Reviewed 17 December 2026 against the [organizer’s brief, judging criteria and FAQ](https://www.wemakedevs.org/aws/winter). This is a prioritized assessment of Pehle, not an official score. The organizers accept local AWS open-source projects. A paid deployment adds no stated judging advantage.

## Submission gates

| Priority | Risk | Evidence or action | Status |
| --- | --- | --- | --- |
| 1 | A team member misses eligibility checks | Confirm check-in and AWS Builder Center student verification for every participant. The organizer permits verification after submission. Confirm 1–4 eligible students. The first local commit is dated 17 Dec at 12:22 IST, during the event. | Account evidence pending |
| 2 | A judge cannot tell where AWS is used | Run [showcase.py](../backend/showcase.py). It checks Boto3 calls against Moto, the decision times, the duplicated claim attempt and inventory. Capture its actual output. | Local proof passed, footage pending |
| 3 | Repository omits files or is inaccessible | The working copy contained untracked imports. A clean source copy built with npm ci and passed the SDK walkthrough. Publish the tested commit and check read access from a signed-out window before submission. | Remote check pending |
| 4 | Late or incomplete entry | Provide repo, write-up and recorded video under three minutes. Use 20 Dec at 22:00 IST as an internal target before the organizer’s midnight cutoff. Check playback, access and submission receipt. | [Write-up](../content/submission.md) and [script](../content/demo_script.md) drafted |

## What could cost judging points

| Priority | Weakness | Change or next test | Status |
| --- | --- | --- | --- |
| 5 | Two disconnected products compete for attention | Lead with one question about who should act first. The opening panel now links the three decisions to the same replay clock. | Implemented |
| 6 | Reviewers see technical labels before a useful action | Removed internal labels from tabs. The new overview shows plain-language actions, first crossings and window states. Verified navigation and page width at 320, 360 and 1280 pixels. | Implemented |
| 7 | A simulated risk score sounds like a weather probability | English and Hindi screens explain model agreement. [Decision assumptions](cost-loss.md) distinguish crop and air signals. Keep the example on Sita. Mustard still lacks a verified boundary. | Labelling fixed, calibration open |
| 8 | A staged alert is presented as an end-to-end forecast trigger | The ten initial messages are seed records. The replay computes decisions separately. The UI and pitch disclose this. The SDK walkthrough separately demonstrates suppression and deduplication in an empty alert store. | Disclosure fixed, technical limitation remains |
| 9 | The demo promises a map, cloud delivery or live forecasts | The script follows the actual app. The README distinguishes the synthetic January replay, December capture, local speech and planned AWS stack. | Corrected |
| 10 | The impact story depends on invented benefits | Show acknowledgments, the inventory conflict and the 12-blanket unmet gap. Avoid claims about yield, lives saved, call delivery or losses prevented. | Evidence bounded to replay |
| 11 | No evidence from intended users | Ask a Hindi speaker to explain the action and deadline without coaching, then ask a coordinator to find unmet needs and reroute a pickup. Record consent, anonymous observations and revisions. | Human review pending |
| 12 | No Hindi voice on the recording device | Keep Hindi text visible. Test the exact device before capture. Use the local voice label and record captions. | Text fallback available, recording pending |
| 13 | Demo state breaks the narrative | Reset before filming. Rewind is read-only. A backend restart clears local state. Race winners can vary. Use the actual winner and suggested bundle. | Walkthrough passed |
| 14 | Multi-user or cloud durability is overstated | The role switcher shares one local replay. Notifications appear in the app. There is no background push, shared cross-device session or verified cloud execution. Keep mock identities local. | Scope disclosed |
| 15 | Handling a later revision creates contradictions | Use the first-trigger time alongside current status. Keep the volunteer window and the independent practice claim buttons distinct. Check the expired view during rehearsal. | Rehearsal pending |
| 16 | Video is hard to follow | Capture one readable phone message, one dashboard change and one reservation conflict. Use captions and crop away unrelated browser tabs. Have someone unfamiliar with the app describe it after one viewing. | Recording pending |

## Remaining engineering risk

Prioritize a forecast-driven farmer example before adding new screens. Preserve the scripted community as a separate practice mode. Verify a below-threshold case, a first crossing, repeat forecasts and a later cleared signal before calling that path automatic. Keep the local SDK path available throughout.

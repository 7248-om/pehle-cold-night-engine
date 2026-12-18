# Pre-build verification

Updated 18 December 2026. The Sydney stack and budget were verified. Participant check-in and enrollment still need team confirmation.

## Winter Hacks

- [x] [Official rules, schedule and judging](https://www.wemakedevs.org/aws/winter) cover 17 Dec at 08:00 IST through midnight at the end of Sunday 20 Dec 2026. Aim to submit by 22:00 IST on Sunday for a buffer.
- [ ] Check in and verify student enrollment on AWS Builder Center. Teams can have 1–4 students. Verification can follow submission.
- [ ] Submit repository, write-up and recorded video **under three minutes**. Target 2:50. No live presentation. Show who benefits, AWS usage, usability and working features. These and the recording itself are the five judging areas.
- [x] Demonstrate meaningful AWS usage for prize eligibility. Local AWS open-source tools qualify. Record the [Boto3 walkthrough](../backend/showcase.py) and identify Moto as the local emulator. A SAM build can also be shown. Docker is optional.

## Data and delivery

- [x] [Khandauli forecast](../backend/data/khandauli.forecast.json) includes hourly temperature, dew point, cloud and wind for GFS and ICON.
- [x] [Crop references](crop-evidence.md) reviewed for the demo. Mustard has no verified numeric cutoff. Local validation remains open.
- [x] [India SMS](https://docs.aws.amazon.com/sms-voice/latest/userguide/registrations-sms-senderid-india.html) has international and domestic routes. Domestic delivery requires DLT registration of the use case and templates, plus entity and template IDs. Use the phone mock without sending SMS.
- [x] [Hindi voices](https://docs.aws.amazon.com/polly/latest/dg/available-voices.html) include Kajal with the [neural engine in Mumbai](https://docs.aws.amazon.com/polly/latest/dg/neural-voices.html) and Aditi with standard. Specify hi-IN explicitly.
- [ ] After AWS setup, run the following with a local profile authorized for polly:DescribeVoices and polly:SynthesizeSpeech. Synthesis can consume credits. Listen for two degrees and the three-to-five time window. Until verified, label any local recording as simulated.

```sh
aws polly describe-voices --region ap-south-1 --language-code hi-IN --include-additional-language-codes --engine neural
aws polly synthesize-speech --region ap-south-1 --language-code hi-IN --voice-id Kajal --engine neural --output-format mp3 --text 'यह एक परीक्षण है। रात तीन बजे से सुबह पाँच बजे के बीच तापमान दो डिग्री सेल्सियस हो सकता है।' /tmp/pehle-test.mp3
afplay /tmp/pehle-test.mp3
```

## AWS region and spending

- [x] AWS lists Mumbai (ap-south-1) endpoints for the proposed services. Links in the first column document regional availability. Pricing links cover usage meters and published allowances. Check account eligibility and remaining usage before deployment.

| Service | Usage to monitor |
| --- | --- |
| [Lambda](https://docs.aws.amazon.com/general/latest/gr/lambda-service.html) | [Requests and compute](https://aws.amazon.com/lambda/pricing/), including 400,000 GB-seconds monthly |
| [DynamoDB](https://docs.aws.amazon.com/general/latest/gr/ddb.html) | [Standard storage](https://aws.amazon.com/dynamodb/pricing/) includes 25 GB. Budget separately for on-demand reads and writes. |
| [S3](https://docs.aws.amazon.com/general/latest/gr/s3.html) | [Storage, requests and downloads](https://aws.amazon.com/s3/pricing/) |
| [Polly](https://docs.aws.amazon.com/general/latest/gr/pol.html) | [Characters by engine](https://aws.amazon.com/polly/pricing/). Cache repeated audio. |
| [Step Functions](https://docs.aws.amazon.com/general/latest/gr/step-functions.html) | [Standard workflows](https://aws.amazon.com/step-functions/pricing/) include 4,000 transitions monthly |
| [EventBridge Scheduler](https://docs.aws.amazon.com/general/latest/gr/eventbridgescheduler.html) | [14 million monthly invocations](https://aws.amazon.com/eventbridge/pricing/). Disable during replay. |
| [API Gateway](https://docs.aws.amazon.com/general/latest/gr/apigateway.html) | [API requests and transfer](https://aws.amazon.com/api-gateway/pricing/) |
| [Amplify](https://docs.aws.amazon.com/general/latest/gr/amplify.html) | [Build minutes, hosting and transfer](https://aws.amazon.com/amplify/pricing/) |

- [ ] If moving to hosted services, check [Free plan terms](https://aws.amazon.com/free/free-tier-faqs/), service access, credits and expiry. AWS India describes a [refundable ₹2 card verification](https://docs.aws.amazon.com/accounts/latest/reference/managing-accounts-india.html). Stay local until ready.
- [ ] Verify the intended identity with `aws sts get-caller-identity` and check role permissions for the planned stack and billing separately. Identity alone does not establish access. Bedrock and Strands are optional and deferred.
- [x] Verified the $5 account-wide [AWS Budget](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html). Verify the notification configuration. Alerts can lag and do not stop spending.

## Demo checks · 18 Dec 2026

Run against `main` at `9a6b2a1`, plus the reroute fix in `bdfda46`.

### H3 · Clean clone

- [x] `git clone` from GitHub into an empty folder, then `./scripts/demo.sh`. It created `backend/.venv`, installed the backend and frontend packages, and started both servers with no manual steps. Python 3.14.7, Node 20.20.2, macOS.
- [x] API answered `/local/status` with `READY`; the app opened at 21:15 IST.
- [ ] Still to do: repeat on a teammate's laptop that has never run the project. The clean folder above shared this Mac's Python, Node and package caches.

### H4 · Golden path, run twice

Run 1 on a fresh run, run 2 after **Reset demo**. Both gave the same result at every step.

| Step | Expected | Run 1 | Run 2 |
| --- | --- | --- | --- |
| 21:15 | Farmer window open; shelter and volunteer waiting | ✓ | ✓ |
| Done | Sita taps हो गया; dashboard goes 0/8 → 1/8 confirmed | ✓ | ✓ |
| 00:00 | 7 flagged; next actions with reasons; 15 of 27 covered, 12 still needed; claim buttons locked | ✓ | ✓ |
| 03:00 | Race: Isha reserves B1, Kabir offered B2 with reason; Market hall 10 → 5; AWS panel shows `TransactWriteItems` | ✓ | ✓ |
| 05:00 | Timeline shown; night report: 1 of 8 confirmed, replies 15 min after sending, 15 of 27 covered, 1 of 3 reserved | ✓ | ✓ |

Also checked on the run: "What changed at 00:00" names Model D and the shelter crossing; **Why not alerted?** lists Pooja (F03) and Geeta (F09); glossary pop-ups open on click; → moves story steps; SMS preview, 125% text toggle and night-log download are present.

Found and fixed: the reason B2 is offered was missing from the race message, because commit `bf58bc8` overwrote the change from `3f3f1ee`. Restored in `bdfda46`.

Isha won both races. The race winner is not guaranteed; narrate whoever the message names.

### Optional tasks added 18 Dec (local branch `next-steps`, up to `362bdbd`)

Each commit was checked out on its own with `git archive` and passed the backend unit suite, the Moto integration suite, `node --test frontend/tests/*.test.js` (95 pass, 0 fail at the tip) and `npx vite build`.

- [x] Golden path re-run once on `362bdbd`: 21:15 farmer open, others waiting; Done 0/8 → 1/8; 00:00 7 flagged, 15 of 27, 12 still needed, claims locked; 03:00 Isha B1, Kabir offered B2 with reason, Market hall 5 in stock; 05:00 timeline and report (1 of 8, 15 min, 15 of 27, 1 of 3). Run once, not twice.
- [x] N04 call list: with the print rules applied, only the call list shows.
- [x] N11 what-if: at 05:00 the 20/35/50% rows match 21:00/00:00/03:00; at 21:15 later captures show "Not yet".
- [x] T3.2 three crops at 21:15: potato 1 of 3, mustard 3 of 3, wheat 0 of 3. Mustard is a demo placeholder.
- [x] T3.3: `backend/showcase.py` prints "December forecast | 8.3°C air minimum | zero triggers"; the panel quotes the same file.
- [x] T4.2 keypad: 48 px keys at 375 px; pressing 1 twice still gives 1/8; text fallback when no Hindi voice.
- [x] T5.2 alert load line: 8 alerts, at most 1 alert per farmer.
- [x] T6.3 zone map: no overlapping or clipped labels at 375 px or on desktop.
- [x] T6.4: claim → pick up → deliver → **Record shelter receipt for B1**; history shows "Receipt recorded by C1"; map shows "B1 received". Both API suites test 403 for volunteers and 409 on repeat.
- [x] N08: every Hindi string sits inside `lang="hi"`; the draft banner shows. Not reviewed by a Hindi speaker.
- [x] N09: offline, two Done taps → "2 queued", dashboard stays 0/8; Sync → 1/8 and "Repeat taps returned the same record".

### Later on 18 Dec (`next-steps` after `80a1442`)

- [x] T6.5 approval gate, off by default: hold → race button locked with "Waiting for the coordinator to approve the pickup plan." → approve → race works; history shows both steps by C1. Both API suites test 403 for volunteers, 409 on a second hold/approve, and that an earlier claim still repeats.
- [x] T8.1 `npm run e2e` (Playwright 1.x, Chromium headless shell): 7 passed, then 7 passed again, about 29 s each, with a freshly started API. Axe found no serious or critical WCAG A/AA violations on the four tabs at 03:00.
- [x] Found while testing: an API that had served about 30 runs in one session stalled on "Loading replay tick" in a second test pass. **Restart the local API right before recording.**
- [x] T9.2 `sam build` and `sam validate --lint` pass with SAM CLI 1.175.0 (`docs/evidence/sam-build.txt`).
- [x] Hosted adapter tested against Moto (`backend/integration/test_hosted.py`): own run per visitor, locked lobby, sessions shared across two simulated containers, TTL on seeded rows, and the package imports without Moto.
- [x] Sydney direct stack deployed. Six Polly recordings generated and hosted playback tested. See [results](evidence/hosted-replay.md).


## Submission handoff, 18 December

- [x] Signed-out GitHub repository and video pages returned HTTP 200. The public GitHub API download matched the original MP4 byte for byte. The video decoded end to end with H.264 video and AAC audio.
- [x] [Write-up](../content/submission.md), [recording](../content/Pehle-demo.mp4) and [deployment evidence](evidence/hosted-replay.md) prepared.
- [ ] Confirm each student's check-in and enrollment status, review narration, submit through the organizer portal and save the receipt.
- [ ] Remove pehle-direct when judging access is no longer needed. The dry run confirmed the target. Expiry alone does not remove resources.

## Field plan · 18 December 2026

- [x] Run 85 backend unit checks, 40 integration checks and 109 frontend Node checks.
- [x] Deploy the existing Sydney stack and verify model counts, resource changes, conservative duration and the before-forecast state on desktop and 360 px phone.
- [x] Run the hosted Field plan accessibility scan and simulate connection loss and replay expiry.
- [x] Document placeholder inputs and review the new user-facing wording for unsupported claims.
- [x] Preserve the original recording and prepare the [2:13 extended cut](../content/Pehle-field-plan.mp4).

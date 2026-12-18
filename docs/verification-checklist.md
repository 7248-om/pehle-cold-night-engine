# Pre-build verification

Reviewed 17 December 2026. Public requirements are checked below. Account checks remain open. No AWS profile or CLI was available locally.

## Winter Hacks

- [x] [Official rules, schedule and judging](https://www.wemakedevs.org/aws/winter) cover 17 Dec at 08:00 IST through midnight at the end of Sunday 20 Dec 2026. Aim to submit by 22:00 IST on Sunday for a buffer.
- [ ] Check in and verify student enrollment on AWS Builder Center. Teams can have 1–4 students. Verification can follow submission.
- [ ] Submit repository, write-up and recorded video **under three minutes**. Target 2:50. No live presentation. Show who benefits, AWS usage, usability and working features. These and the recording itself are the five judging areas.
- [ ] Demonstrate meaningful AWS usage for prize eligibility. Local AWS open-source tools qualify. Record the [Boto3 walkthrough](../backend/showcase.py) and identify Moto as the local emulator. A SAM build can also be shown. Docker is optional.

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
- [ ] Confirm billing access, recipient and threshold before creating an account-wide [AWS Budget](https://docs.aws.amazon.com/cost-management/latest/userguide/budgets-managing-costs.html). Verify the notification configuration. Alerts can lag and do not stop spending.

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

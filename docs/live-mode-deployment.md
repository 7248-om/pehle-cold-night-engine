# Deploying live mode to AWS: guide for the teammate with AWS access

**Branch:** `feature/live-mode` · **Written:** 19 Dec 2026 · **Stack today:** `pehle-direct` in Sydney (`ap-southeast-2`), deployed by `scripts/aws-direct.sh`.

Live mode (real sign-in, admin panel, farmer registration, real forecasts, crop photos) works on a laptop today. **Redeploying is not enough** to make it work on the hosted link: the Lambda does not include the live code yet, and the stack is missing a few AWS pieces. This guide lists both.

- **Part A: code changes.** No AWS access needed. Anyone can do them on the branch, and they are tested offline.
- **Part B: AWS steps.** Only someone with access to the team's AWS account can do them.
- **Part C: check, run and tear down.**

> **Do not do this before the hackathon submission (Sun 20 Dec, 22:00 IST) unless the whole team agrees.** The submitted demo is on `main`. Merging or redeploying live mode is a separate, later change.

---

## What the hosted stack does today

`infra/direct.yaml` creates one Lambda (`HostedFunction`) behind an HTTP API, one DynamoDB table (`PehleStateTable`, keys `pk`/`sk`, TTL on `expires_at`), one private S3 bucket, and a log group kept for 7 days. The Lambda serves the website files and the **demo replay API** (`/v1`). Every request is refused with 410 after `DEMO_EXPIRES_AT`, which `aws-direct.sh` only allows up to **3 days** ahead.

## Why live mode does not work there yet

| Gap | Where | Effect |
|---|---|---|
| The `live/` package is not copied into the Lambda | `backend/Makefile` (`build-HostedFunction`) | `/v2` answers 404 "Live mode is not enabled" |
| The hosted server never creates a `LiveAPI` | `backend/hosted_app.py` (`build_server`) | Same |
| Responses are always JSON | `hosted_app.handle_event` | Photos (`Binary`) cannot be returned |
| No `DeleteItem` permission | `HostedRole` in `infra/direct.yaml` | Sign-out, used sign-in codes, finished registrations and photo deletes fail |
| No S3 access for photos | `HostedRole` | Photo upload fails |
| No email sending | No SES set up | Sign-in codes only reach the Lambda's logs |
| No secret for sign-in codes | No SSM parameter | Without it, every cold start would invent a new key and codes would fail at random |
| No hourly forecast refresh | No EventBridge schedule | Forecasts only update when staff press **Fetch forecast** |
| Whole site stops after at most 3 days | `DEMO_EXPIRES_AT`, `aws-direct.sh` | Real users lose access when the demo expires |
| Live data sits in the demo stack | `PehleStateTable` | `aws-teardown.sh` would delete every real account, farm and photo |

---

## Part A: code changes (no AWS access needed)

These are small and can be tested offline with Moto. Claude can make them on `feature/live-mode` if asked.

1. **Ship the live code.** In `backend/Makefile`, `build-HostedFunction`: also copy `live/` (`mkdir -p "$(ARTIFACTS_DIR)/live" && cp live/*.py "$(ARTIFACTS_DIR)/live/"`).
2. **Create the live API in the Lambda.** In `hosted_app.build_server`, when `PEHLE_LIVE=on`, attach
   `LiveAPI(DynamoStore(table), secret, SesMailer(boto3.client("sesv2"…), sender), photos=S3Photos(s3, bucket))`.
   Read the secret once per cold start from SSM (`/pehle/live/secret`, `WithDecryption=True`). `SesMailer` currently calls the SES v1 `send_email`; keep it, or switch it to SES v2.
3. **Return photos.** In `handle_event`, when the body is `live.api.Binary`, return it base64-encoded with `isBase64Encoded: true` and its own `Content-Type`. Also add `X-Content-Type-Options: nosniff`.
4. **Scheduled refresh.** In `lambdas/hosted.py`, before the HTTP handling: if the event is `{"pehle_live": "refresh"}` (from the scheduler, never from the API), call `_server.live.refresh_all()` and log the result.
5. **First admin.** In `lambdas/hosted.py`: if the event is `{"pehle_live": "bootstrap-admin", "email": …, "name": …}`, call `bootstrap_admin`. It refuses once any user exists. Only someone who can invoke the Lambda directly (AWS access) can trigger it. API Gateway events never have this shape.
6. **Separate expiry for live mode.** Skip the `DEMO_EXPIRES_AT` 410 for `/v2/*` and `/?app=live`, or deploy live mode as its own stack (recommended, Part B step 1).
7. **Tests.** Add Moto tests: `/v2` through `handle_event`, a photo round trip as base64, the refresh and bootstrap events, and SES sending (Moto supports SES after verifying the sender).

---

## Part B: AWS steps (teammate with AWS access)

Work in **one region**: Sydney (`ap-southeast-2`), like the current stack. Run commands in your own terminal with your own AWS login. **Never paste keys, the secret or codes into chat, screenshots or commits.**

### 1. Decide where live data lives

**Recommended:** a separate stack `pehle-live`, so tearing down the demo can never delete real people's data.

- Copy `infra/direct.yaml` to `infra/live.yaml` (or add parameters) with:
  - `DeletionPolicy: Retain` and `UpdateReplacePolicy: Retain` on the table and the bucket.
  - `PointInTimeRecoverySpecification: {PointInTimeRecoveryEnabled: true}` on the table (backups).
  - No `DemoExpiresAt`, or one far in the future.
- Add a `scripts/aws-live.sh` like `aws-direct.sh` with `--stack-name pehle-live` and without the 3-day check.

### 2. Create the sign-in secret (once)

```bash
aws ssm put-parameter --region ap-southeast-2 --name /pehle/live/secret --type SecureString --value "$(openssl rand -hex 32)"
```

It never needs to be seen again. Changing it makes all open sign-in codes invalid. Sessions keep working.

### 3. Set up email for sign-in codes (Amazon SES)

1. Choose a sender, ideally an address on a domain the team controls (for example `no-reply@<your-domain>`). A personal Gmail sender often lands in spam.
2. Verify it (domain: add the DKIM DNS records SES shows you):
   ```bash
   aws sesv2 create-email-identity --region ap-southeast-2 --email-identity no-reply@your-domain.example
   ```
3. **SES starts in a sandbox:** it only sends to addresses you have also verified. That is fine for the team. To email real farmers, request production access in the SES console (Account dashboard → *Request production access*), describing one-time sign-in codes, low volume and opt-in users. Approval usually takes about a day.
4. Note the sender for the stack parameter `PEHLE_MAIL_FROM`.

### 4. Add the missing permissions and resources to the template

In `HostedRole` (or the new live stack's role):

```yaml
- Effect: Allow
  Action: [dynamodb:DeleteItem]
  Resource: !GetAtt PehleStateTable.Arn
- Effect: Allow
  Action: [s3:GetObject, s3:PutObject, s3:DeleteObject]
  Resource: !Sub '${PehleArtifactsBucket.Arn}/live-photos/*'
- Effect: Allow
  Action: [ssm:GetParameter]
  Resource: !Sub 'arn:aws:ssm:${AWS::Region}:${AWS::AccountId}:parameter/pehle/live/secret'
- Effect: Allow
  Action: [ses:SendEmail]
  Resource: '*'
  Condition: {StringEquals: {ses:FromAddress: !Ref MailFrom}}
```

Environment variables on the function: `PEHLE_LIVE: "on"`, `PEHLE_MAIL_FROM: !Ref MailFrom`.

Hourly forecast refresh, 3 PM–7 AM IST (EventBridge Scheduler supports a time zone):

```yaml
LiveRefreshSchedule:
  Type: AWS::Scheduler::Schedule
  Properties:
    ScheduleExpression: cron(0 15-23,0-6 * * ? *)
    ScheduleExpressionTimezone: Asia/Kolkata
    FlexibleTimeWindow: {Mode: 'OFF'}
    Target:
      Arn: !GetAtt HostedFunction.Arn
      RoleArn: !GetAtt SchedulerRole.Arn
      Input: '{"pehle_live": "refresh"}'
SchedulerRole:   # trusted by scheduler.amazonaws.com, allowed lambda:InvokeFunction on HostedFunction only
```

Also:
- **API throttling:** the current 10 requests/second with bursts of 20 is fine for a pilot.
- **Log retention:** keep at 7 days. Logs never contain codes once SES is on. Check that `ConsoleMailer` is not used in AWS.
- **Billing alarm:** create an AWS Budget (for example USD 10 a month) with an email alert.

### 5. Deploy

From a clean checkout of the agreed commit:

```bash
git switch feature/live-mode && git pull
```
```bash
AWS_REGION=ap-southeast-2 scripts/aws-live.sh
```

(`aws-live.sh` is the script from step 1. For a combined stack, use `aws-direct.sh` with the template changes instead.)

### 6. Create the first admin (once)

```bash
aws lambda invoke --region ap-southeast-2 --function-name <HostedFunction name from the stack outputs> --cli-binary-format raw-in-base64-out --payload '{"pehle_live":"bootstrap-admin","email":"<admin email>","name":"<admin name>"}' /dev/stdout
```

It answers `ALREADY_SET_UP` if anyone already exists. After that, invite everyone else from **People** in the app.

---

## Part C: check, run and tear down

### Check on the deployed link (private browser window)

1. Open `<SiteUrl>/?app=live`. The sign-in page shows.
2. Sign in as the admin. The code arrives **by email** (check spam), not in the logs.
3. **Villages & zones:** add a village and a zone (village centre, not a home).
4. In a second private window, **New farmer? Register** with another verified address (in the SES sandbox), confirm the code and see *Waiting for approval*.
5. Admin: **People → Approve**. Farmer: **Check again → My farm**, add a field and upload a photo. Download the photo and check that it has no location (for example `exiftool photo.jpg` shows no GPS).
6. **Tonight board → Fetch forecast.** The farm shows *Clear* or *Frost risk* with the forecast time.
7. Next day: the board's forecast time moves every hour after 3 PM IST, which shows the schedule works. Check *Audit log* for `forecast.fetched`.
8. Sign out, and confirm the old tab is refused.
9. Confirm the demo at `<SiteUrl>/` still works.

### Running costs (check current prices)

Pay-per-use pieces only: Lambda, HTTP API, DynamoDB on-demand, S3 (photos), SES (cents per thousand emails), EventBridge Scheduler (17 runs a day), SSM standard parameter (free). A pilot with a few villages should cost a few dollars a month or less. The Budget alarm is the safety net.

### Tear down

- **Demo stack:** `scripts/aws-teardown.sh` as before.
- **Live stack:** only when the team decides to delete real users' data, and after telling them. With `Retain`, the table and bucket survive stack deletion and must be emptied and deleted by hand: `aws s3 rm s3://<bucket> --recursive`, then delete the bucket and the table.
- Delete the SSM parameter and the SES identity if no longer used.

---

## Still not covered by this guide

| Item | Status |
|---|---|
| WhatsApp or SMS alerts to farmers | Not built. Needs Meta business verification and approved templates, or an SMS provider, plus farmer opt-in |
| Farmer data export and account deletion | Not built. Admins can only disable accounts |
| Agronomic review of the placeholder numbers | Needs a KVK or agricultural university contact |
| Custom domain and HTTPS certificate | Optional: CloudFront or API Gateway custom domain with ACM |
| Privacy notice reviewed under India's DPDP Act 2023 | Needs someone qualified |

## Summary for the teammate

1. Get Part A merged on `feature/live-mode` (code, offline tests).
2. Create the SSM secret (B2) and an SES sender (B3).
3. Deploy a separate `pehle-live` stack with the extra permissions and schedule (B1, B4, B5).
4. Create the first admin (B6) and run the checks in Part C.
5. Set a budget alarm, and only tear down the live stack after telling its users.

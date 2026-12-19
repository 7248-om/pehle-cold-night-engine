# Deploying live mode to AWS: guide for the teammate with AWS access

**Branch:** `feature/live-mode` · **Updated:** 19 Dec 2026 · **Existing demo stack:** `pehle-direct` in Sydney (`ap-southeast-2`), deployed by `scripts/aws-direct.sh`.

Live mode (real sign-in, admin panel, farmer registration, real forecasts, alert emails, crop photos) works on a laptop today. **The code for AWS is ready and tested offline with Moto.** What is left needs someone with access to the team's AWS account: one secret, one email sender, one deploy command, and one command to create the first admin.

> **Do not do this before the hackathon submission (Sun 20 Dec, 22:00 IST) unless the whole team agrees.** The submitted demo is on `main`. Live mode is a separate stack and a later change.

---

## What is already done (no AWS needed)

| Piece | Where |
|---|---|
| `/v2` live API inside the hosted Lambda, on DynamoDB (`LIVE#` keys), private S3 photos (encrypted) and SES email | `backend/hosted_app.py` (`build_live`), `backend/lambdas/hosted.py` |
| Live code shipped in the Lambda package | `backend/Makefile` (`build-HostedFunction`) |
| Photos returned through API Gateway (base64), `nosniff` on every response | `hosted_app.handle_event` |
| Sign-in secret read from SSM at cold start, never in environment variables | `lambdas/hosted.py` (`_live`) |
| Scheduler event `{"pehle_live": "refresh"}`: forecasts, then reminders | `hosted_app.handle_task` |
| Operator event `{"pehle_live": "bootstrap-admin", …}`: the first admin, once | `hosted_app.handle_task` |
| Live routes and site files keep working after the demo's expiry date; demo routes still stop | `lambdas/hosted.py` (`is_live_request`) |
| Separate stack `pehle-live`: table and bucket **retained** on deletion, table backups (point-in-time recovery), scoped permissions, hourly schedule 3 PM–6 AM IST, an error alarm | `infra/live.yaml` (passes `sam validate --lint`) |
| Deploy script with checks | `scripts/aws-live.sh` |
| Tests | `backend/integration/test_hosted_live.py`, `backend/integration/test_template.py` |

None of this has run against real AWS. Moto behaves like AWS for these calls, but the first real deploy is still the real test.

---

## Steps for the teammate with AWS access

Run these in your own terminal with your own AWS login, in **Sydney (`ap-southeast-2`)**. **Never paste keys, the secret or sign-in codes into chat, screenshots or commits.**

### 1. Create the sign-in secret (once)

```bash
aws ssm put-parameter --region ap-southeast-2 --name /pehle/live/secret --type SecureString --value "$(openssl rand -hex 32)"
```

Nobody needs to see it again. Changing it makes open sign-in codes invalid; sessions keep working.

### 2. Set up the email sender (Amazon SES)

1. Choose a sender, ideally on a domain the team controls (for example `no-reply@<your-domain>`). A Gmail sender often lands in spam.
2. Verify it. For a domain, add the DKIM DNS records SES shows you.
   ```bash
   aws sesv2 create-email-identity --region ap-southeast-2 --email-identity no-reply@your-domain.example
   ```
3. **SES starts in a sandbox:** it only emails addresses you have also verified. That is enough for the team to test. To email real farmers, request production access in the SES console (*Account dashboard → Request production access*): one-time sign-in codes and frost alerts, low volume, people who signed up. Approval usually takes about a day.

### 3. Deploy

From a clean checkout of the agreed commit:

```bash
git switch main && git pull --ff-only
```
```bash
AWS_REGION=ap-southeast-2 PEHLE_MAIL_FROM=no-reply@your-domain.example scripts/aws-live.sh
```

The script checks that the secret exists, builds the site, and deploys the `pehle-live` stack. It prints the outputs: `SiteUrl` and `HostedFunctionName`.

On first deployment, the script reads the generated HTTPS origin and deploys again to include it in alert emails. Set `PEHLE_SITE_URL` to override it with a custom origin. Open `<SiteUrl>/?app=live` for sign-in.

### 4. Create the first admin (once)

```bash
aws lambda invoke --region ap-southeast-2 --function-name <HostedFunctionName> --cli-binary-format raw-in-base64-out --payload '{"pehle_live":"bootstrap-admin","email":"<admin email>","name":"<admin name>"}' /dev/stdout
```

It answers `{"ok": true, …}` once, and `ALREADY_SET_UP` after that. Everyone else is invited from **People** in the app, or registers and waits for approval.

### 5. Safety nets

- **Budget:** create an AWS Budget (for example USD 10 a month) with an email alert.
- **Error alarm:** set `PEHLE_ALARM_TOPIC_ARN` to the regional SNS topic ARN when deploying. Confirm the email subscription, then verify the alarm action in CloudWatch. A confirmed subscription alone does not connect the alarm.

---

## Check on the deployed link (private browser window)

1. Open `<SiteUrl>/?app=live`. The sign-in page shows.
2. Sign in as the admin. The code arrives **by email** (check spam).
3. **Villages & zones:** add a village and a zone (village centre, not anyone's home).
4. In a second private window, **New farmer? Register** with another verified address, confirm the code and see *Waiting for approval*.
5. Admin: **People → Approve**. Farmer: **Check again → My farm**, add a field and upload a photo. Download the photo and check it has no location (for example `exiftool photo.jpg` shows no GPS).
6. **Tonight board → Fetch forecast.** The farm shows *Clear* or *Frost risk* with the forecast time. On a frost night the farmer also gets an email.
7. **Settings:** pause emails, check the banner on the board, unpause.
8. Next day: the forecast time on the board moves every hour after 3 PM IST, which shows the schedule works. *Audit log* shows `forecast.fetched`.
9. **My data:** download works; sign out and confirm the old tab is refused.
10. The demo at `<SiteUrl>/` also works on this stack. The old `pehle-direct` demo is unchanged.

## Running costs (check current prices)

Pay-per-use only: Lambda, HTTP API, DynamoDB on-demand with point-in-time recovery, S3 for photos, SES (cents per thousand emails), EventBridge Scheduler (16 runs a day), one CloudWatch alarm, SSM standard parameter (free). A pilot with a few villages should cost a few dollars a month. The Budget alert is the safety net.

## Tear down

- **Demo stack:** `scripts/aws-teardown.sh` as before. It does not touch `pehle-live`.
- **Live stack:** only when the team decides to delete real people's data, and after telling them. Run `sam delete --stack-name pehle-live`. The table and bucket are **retained** by design: empty and delete them by hand (`aws s3 rm s3://<bucket> --recursive`, then delete the bucket and the table).
- Delete the SSM parameter and the SES identity if no longer used.

---

## Still not covered

| Item | Status |
|---|---|
| WhatsApp or SMS alerts | Not built. Needs Meta business verification and approved templates, or an SMS provider, plus farmer opt-in. Email is the channel for now. |
| Fluent review of Hindi screens and emails | Needs a fluent Hindi speaker |
| Agronomic review of placeholder numbers | Needs a KVK or agricultural university contact. Admins can update thresholds in **Crop rules**. |
| Privacy notice reviewed under India's DPDP Act 2023, retention periods | Needs someone qualified. Data export and account deletion are built. |
| Custom domain | Optional: API Gateway custom domain with an ACM certificate |

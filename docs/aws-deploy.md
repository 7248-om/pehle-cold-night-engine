# Deploying the hosted demo to AWS

The judges' default path stays local (`./scripts/demo.sh`, Moto, no account). This page is for the optional hosted copy: the same synthetic night, served from your AWS account.

## What gets created

One CloudFormation stack, `pehle-demo`, in Mumbai (`ap-south-1`), from [infra/template.yaml](../infra/template.yaml) with `HostWebsite=true`:

| Part | Resource | Notes |
| --- | --- | --- |
| Website | `SiteBucket` (private S3) + `SiteDistribution` (CloudFront) | Only CloudFront can read the bucket |
| Replay API | `HostedApi` (HTTP API) → `HostedFunction` (Lambda, Python 3.12) | Same router as `local_demo.py`; no sign-in; throttled to 10 requests/s, burst 20 |
| Data | `PehleStateTable` (DynamoDB, on demand) + `PehleArtifactsBucket` (S3) | Synthetic demo night only. Each visitor's run and session expires after 48 h (TTL) |
| Also in the stack, unused by the site | `PehleApi` (IAM-only), the other Lambdas, `NightWorkflow` (schedule disabled), `AlertEscalation`, `VoiceFunction`, alarms | `VoiceFunction` is run by hand for the Polly check |

CloudFront forwards `/v1/*`, `/local/*` and `/runs/*` to the API, so the site and API share one origin and the API sends no CORS headers.

**Public by design:** anyone with the CloudFront link can open the site and start a run. It holds no real people's data. Run R1 is a shared lobby used only to start each visitor's own run; it can't be advanced or reset.

**Not cleaned up by TTL:** the few records written during a visit (Done taps, claims, audit entries) have no `expires_at`. They are tiny and are removed with the stack.

## Steps you do (credentials stay with you)

1. AWS console → region **Asia Pacific (Mumbai)**.
2. **IAM → Users → Create user** `pehle-deployer`, no console access, policy **AdministratorAccess**. The stack creates IAM roles, so narrower policies are fiddly. Delete the user after judging.
3. The user → **Security credentials → Create access key → CLI**.
4. In your own terminal: `aws configure --profile pehle` (region `ap-south-1`, output `json`). Never paste keys into chat or commit them.
5. Optional but recommended: **Billing → Budgets → Create budget**, monthly, $5, with an email alert. Alerts can arrive late and do not stop spending.

## Commands

```bash
AWS_PROFILE=pehle ./scripts/aws-deploy.sh      # sam build + deploy, upload the site, smoke test
AWS_PROFILE=pehle ./scripts/aws-polly-check.sh # T4.4: Polly once per Hindi script, second call cached
AWS_PROFILE=pehle ./scripts/aws-teardown.sh    # empty the buckets, delete the stack
```

The deploy prints the website URL. Website build: `VITE_DEPLOYMENT=aws`, which changes the badge, **Show AWS calls** and **How it runs** to name the real services. Only the parts the site actually uses are marked as running on AWS.

## Cost at demo traffic

Expect cents. Lambda, API Gateway, DynamoDB on demand, S3 and CloudFront all charge per request or GB, and a demo uses very few. Polly charges per character: four short scripts, each synthesized once and then cached. Check **Billing → Bills** after deploying and after teardown.

## Teardown

Run `aws-teardown.sh` after judging ends. It empties the two buckets (S3 refuses to delete a non-empty bucket) and deletes the stack. SAM's own `aws-sam-cli-managed-default` stack, holding the uploaded code, stays; delete it in CloudFormation if you no longer use SAM. Then delete the `pehle-deployer` user's access key.

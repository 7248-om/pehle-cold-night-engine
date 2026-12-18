# Deploying the hosted demo to AWS

The judges' default path stays local (`./scripts/demo.sh`, Moto, no account). This page is for the optional hosted copy: the same synthetic night, served from your AWS account.

## What gets created

One CloudFormation stack, `pehle-demo`, in the selected project region, from [infra/template.yaml](../infra/template.yaml) with `HostWebsite=true`:

| Part | Resource | Notes |
| --- | --- | --- |
| Website | `SiteBucket` (private S3) + `SiteDistribution` (CloudFront) | Only CloudFront can read the bucket |
| Replay API | `HostedApi` (HTTP API) → `HostedFunction` (Lambda, Python 3.12) | Same router as `local_demo.py`; no sign-in; throttled to 10 requests/s, burst 20 |
| Data | `PehleStateTable` (DynamoDB, on demand) + `PehleArtifactsBucket` (S3) | Synthetic demo night only. Each visitor's run and session expires after 48 h (TTL) |
| Also in the stack, unused by the site | `PehleApi` (IAM-only), the other Lambdas, `NightWorkflow` (schedule disabled), `AlertEscalation`, `VoiceFunction`, alarms | `VoiceFunction` is run by hand for the Polly check |

CloudFront forwards `/v1/*`, `/local/*` and `/runs/*` to the API, so the site and API share one origin and the API sends no CORS headers.

**Public by design:** anyone with the CloudFront link can open the site and start a run. It holds no real people's data. Run R1 is a shared lobby used only to start each visitor's own run; it can't be advanced or reset.

**Not cleaned up by TTL:** the few records written during a visit (Done taps, claims, audit entries) have no `expires_at`. They are tiny and are removed with the stack.

## Temporary access

Use a deployment profile authorized for the project's region. This demo uses Sydney. Keep credentials out of the repository. Check the budget alert before deploying.

```bash
export AWS_PROFILE=pehle AWS_REGION=ap-southeast-2
aws login --profile pehle --region "$AWS_REGION"
aws configure set region "$AWS_REGION" --profile pehle
python3 backend/demo_voice.py polly
./scripts/aws-deploy.sh
```

The API stops processing replay requests after 72 hours by default. Set `PEHLE_EXPIRES_AT` to a fixed UTC Unix timestamp in seconds before redeploying to preserve an earlier deadline. The public files and infrastructure remain until teardown.

To test the synthetic replay with Chrome installed, run this from the frontend directory after installing dependencies.

```bash
PEHLE_SITE_URL=https://YOUR-DISTRIBUTION.cloudfront.net npx playwright test --config playwright.hosted.config.js
```

The deploy prints the website URL. Website build: `VITE_DEPLOYMENT=aws`, which changes the badge, **Show AWS calls** and **How it runs** to name the real services. Only the parts the site actually uses are marked as running on AWS.

## Cost at demo traffic

Lambda, API Gateway, DynamoDB on demand, S3 and CloudFront all charge per request or GB, and a demo uses very few. Polly charges per character: six short demo clips, each synthesized once and then cached. Check **Billing → Bills** after deploying and after teardown.

## Teardown

Run `AWS_PROFILE=pehle AWS_REGION=ap-southeast-2 ./scripts/aws-teardown.sh` after judging ends. It empties the two buckets (S3 refuses to delete a non-empty bucket) and deletes the stack. SAM's own `aws-sam-cli-managed-default` stack, holding the uploaded code, stays; delete it in CloudFormation if you no longer use SAM.

## Direct HTTPS deployment for Sydney

The hackathon deployment uses `infra/direct.yaml` and stack `pehle-direct`. This path works without CloudFront. API Gateway routes both static files and synthetic replay requests to one Lambda. The function reads the packaged site, stores forecast objects in private S3 and uses DynamoDB for sessions and replay records. There is no nightly job or outbound messaging.

Use the temporary profile setup above and generate the Polly pack. Skip the CloudFront deployment command. Set `PEHLE_EXPIRES_AT` to the fixed event end in Unix seconds, at most 72 hours away. Run `./scripts/aws-direct.sh`. Use its SiteUrl output as PEHLE_SITE_URL for the browser tests.

After expiry the Lambda returns HTTP 410 for both the site and API. Requests can still incur costs. Remove the stack after judging with the following command from the repository root.

```sh
AWS_REGION=ap-southeast-2 AWS_PROFILE=pehle PEHLE_STACK=pehle-direct ./scripts/aws-teardown.sh
```

To preview the direct deployment cleanup without deleting anything, run this read-only check first. Expect stack pehle-direct in Sydney and the ArtifactsBucketName output. The command without --dry-run permanently removes the replay. The SAM upload bucket is managed separately.

```sh
AWS_REGION=ap-southeast-2 AWS_PROFILE=pehle PEHLE_STACK=pehle-direct ./scripts/aws-teardown.sh --dry-run
```

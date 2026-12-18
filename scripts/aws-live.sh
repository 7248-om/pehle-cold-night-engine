#!/usr/bin/env bash
# Deploy live mode as its own stack, pehle-live. Needs AWS access; see docs/live-mode-deployment.md.
#   AWS_PROFILE=pehle PEHLE_MAIL_FROM=no-reply@your-domain ./scripts/aws-live.sh
# Optional: PEHLE_SITE_URL=https://… puts a link to the site in alert emails (redeploy once you know the URL).
# Before the first deploy: create the SSM secret and verify the SES sender (guide, Part B).
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_REGION="${AWS_REGION:-ap-southeast-2}" SAM_CLI_TELEMETRY=0
: "${PEHLE_MAIL_FROM:?Set PEHLE_MAIL_FROM to the verified SES sender}"
STACK="${PEHLE_LIVE_STACK:-pehle-live}"
aws ssm get-parameter --name /pehle/live/secret --query Parameter.Name --output text >/dev/null \
  || { echo "Create the /pehle/live/secret SSM parameter first (guide, Part B step 2)." >&2; exit 1; }
python3 backend/demo_voice.py polly
(cd frontend && VITE_DEPLOYMENT=aws VITE_AWS_REGION="$AWS_REGION" VITE_API_BASE_URL="" npm run build)
sam build -t infra/live.yaml --build-dir .aws-sam/live
site=.aws-sam/live/HostedFunction/site
mkdir -p "$site/pehle-voice"
cp -R frontend/dist/assets frontend/dist/index.html frontend/dist/farm-worker.js "$site/"
cp frontend/dist/pehle-voice/polly-*.mp3 "$site/pehle-voice/"
sam deploy -t .aws-sam/live/template.yaml --stack-name "$STACK" --resolve-s3 \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --no-confirm-changeset \
  --parameter-overrides MailFrom="$PEHLE_MAIL_FROM" SiteUrl="${PEHLE_SITE_URL:-}" --tags project=pehle
aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].Outputs' --output table

#!/usr/bin/env bash
# Deploy live mode as its own stack, pehle-live. Needs AWS access; see docs/live-mode-deployment.md.
#   AWS_PROFILE=pehle PEHLE_MAIL_FROM=no-reply@your-domain ./scripts/aws-live.sh
# Optional: PEHLE_SITE_URL overrides the API origin. PEHLE_ALARM_TOPIC_ARN connects SNS.
# Before the first deploy: create the SSM secret and verify the SES sender (guide, Part B).
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_REGION="${AWS_REGION:-ap-southeast-2}" SAM_CLI_TELEMETRY=0
: "${PEHLE_MAIL_FROM:?Set PEHLE_MAIL_FROM to the verified SES sender}"
STACK="${PEHLE_LIVE_STACK:-pehle-live}"
aws ssm get-parameter --name /pehle/live/secret --query Parameter.Name --output text >/dev/null \
  || { echo "Create the /pehle/live/secret SSM parameter first (guide, Part B step 2)." >&2; exit 1; }
python3 backend/demo_voice.py polly
# Keep the sign-in notice aligned with the sending region at release time.
export VITE_SES_SANDBOX=true
if [[ "$(aws sesv2 get-account --query ProductionAccessEnabled --output text)" == True ]]; then
  export VITE_SES_SANDBOX=false
fi
(cd frontend && VITE_HOME=live VITE_DEPLOYMENT=aws VITE_AWS_REGION="$AWS_REGION" VITE_API_BASE_URL="" npm run build)
sam build -t infra/live.yaml --build-dir .aws-sam/live
site=.aws-sam/live/HostedFunction/site
mkdir -p "$site/pehle-voice"
cp -R frontend/dist/assets frontend/dist/index.html frontend/dist/farm-worker.js "$site/"
cp frontend/dist/pehle-voice/polly-*.mp3 "$site/pehle-voice/"
params=("MailFrom=$PEHLE_MAIL_FROM")
if [[ -n "${PEHLE_ALARM_TOPIC_ARN:-}" ]]; then
  params+=("AlarmTopicArn=$PEHLE_ALARM_TOPIC_ARN")
fi
if [[ -n "${PEHLE_SITE_URL:-}" ]]; then
  params+=("SiteUrl=$PEHLE_SITE_URL")
fi
# Plant photo helper: PEHLE_GEMINI_PARAM names an SSM SecureString the team created. Off when unset.
if [[ -n "${PEHLE_GEMINI_PARAM:-}" ]]; then
  params+=("GeminiParameter=$PEHLE_GEMINI_PARAM")
fi
# Upload the function bundle but supply the small template directly to CloudFormation.
sam package -t .aws-sam/live/template.yaml --resolve-s3 --output-template-file .aws-sam/live-packaged.yaml
deploy_live() {
  aws cloudformation deploy --template-file .aws-sam/live-packaged.yaml --stack-name "$STACK" \
    --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset \
    --parameter-overrides "${params[@]}" --tags project=pehle
}
deploy_live
if [[ -z "${PEHLE_SITE_URL:-}" ]]; then
  configured=$(aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Parameters[?ParameterKey=='SiteUrl'].ParameterValue | [0]" --output text)
  if [[ -z "$configured" || "$configured" == None ]]; then
    origin=$(aws cloudformation describe-stacks --stack-name "$STACK" \
      --query "Stacks[0].Outputs[?OutputKey=='SiteUrl'].OutputValue | [0]" --output text)
    [[ "$origin" == https://* ]] || { echo "Missing HTTPS site output" >&2; exit 1; }
    params+=("SiteUrl=$origin")
    deploy_live
  fi
fi
aws cloudformation describe-stacks --stack-name "$STACK" --query 'Stacks[0].Outputs' --output table

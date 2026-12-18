#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export AWS_REGION="${AWS_REGION:-ap-southeast-2}" SAM_CLI_TELEMETRY=0
: "${PEHLE_EXPIRES_AT:?Set an expiry in Unix seconds}"
(( PEHLE_EXPIRES_AT > $(date +%s) && PEHLE_EXPIRES_AT <= $(date +%s) + 259200 ))
# Reuse the six cached clips or generate missing ones before Vite reads the index.
python3 backend/demo_voice.py polly
(cd frontend && VITE_DEPLOYMENT=aws VITE_AWS_REGION="$AWS_REGION" VITE_API_BASE_URL="" npm run build)
sam build -t infra/direct.yaml --build-dir .aws-sam/direct
site=.aws-sam/direct/HostedFunction/site
mkdir -p "$site/pehle-voice"
cp -R frontend/dist/assets frontend/dist/index.html frontend/dist/farm-worker.js "$site/"
cp frontend/dist/pehle-voice/polly-*.mp3 "$site/pehle-voice/"
sam deploy -t .aws-sam/direct/template.yaml --stack-name pehle-direct --resolve-s3 \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --no-confirm-changeset \
  --parameter-overrides DemoExpiresAt="$PEHLE_EXPIRES_AT" --tags project=pehle

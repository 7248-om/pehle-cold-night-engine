#!/usr/bin/env bash
# Deploy the hosted Pehle demo (synthetic data) to your AWS account, then upload the website.
# Creates billable resources: Lambda, API Gateway, DynamoDB, S3, CloudFront, CloudWatch Logs.
# Remove everything with scripts/aws-teardown.sh.
#   AWS_PROFILE=pehle ./scripts/aws-deploy.sh
set -euo pipefail
cd "$(dirname "$0")/.."

STACK="${PEHLE_STACK:-pehle-demo}"
REGION="${AWS_REGION:-ap-south-1}"
export AWS_REGION="$REGION" SAM_CLI_TELEMETRY=0

for tool in aws sam npm; do command -v "$tool" >/dev/null || { echo "Missing $tool." >&2; exit 1; }; done
echo "Account: $(aws sts get-caller-identity --query Arn --output text)"
echo "Stack $STACK in $REGION"

(cd infra && sam build && sam deploy --stack-name "$STACK" --region "$REGION" --resolve-s3 \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --no-confirm-changeset \
  --parameter-overrides HostWebsite=true DemoExpiresAt="${PEHLE_EXPIRES_AT:-$(($(date +%s) + 259200))}" --tags project=pehle purpose=winter-hacks-demo)

output() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
SITE_URL=$(output SiteUrl); BUCKET=$(output SiteBucketName); DIST=$(output SiteDistributionId)

(cd frontend && VITE_DEPLOYMENT=aws VITE_AWS_REGION="$REGION" npx vite build)
aws s3 sync frontend/dist "s3://$BUCKET" --exclude "pehle-voice/mac-*" --delete --cache-control "public,max-age=300"
aws s3 cp frontend/dist/index.html "s3://$BUCKET/index.html" --cache-control "no-cache"
aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" --query Invalidation.Id --output text

echo "Smoke test: $SITE_URL/local/status"
curl -fsS --retry 5 --retry-delay 10 --retry-all-errors "$SITE_URL/local/status" | head -c 300; echo
echo "Website: $SITE_URL"

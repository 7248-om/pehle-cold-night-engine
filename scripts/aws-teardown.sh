#!/usr/bin/env bash
# Delete the hosted Pehle demo: empties its buckets, then deletes the CloudFormation stack.
# Permanent: all demo runs, logs and uploaded files in the stack are removed.
#   AWS_PROFILE=pehle ./scripts/aws-teardown.sh
set -euo pipefail
STACK="${PEHLE_STACK:-pehle-demo}"
export AWS_REGION="${AWS_REGION:-ap-south-1}" SAM_CLI_TELEMETRY=0

if [[ "${1:-}" == --dry-run ]]; then
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query 'Stacks[0].[StackName,StackStatus,Outputs[?OutputKey==`ArtifactsBucketName` || OutputKey==`SiteBucketName`].OutputKey]'
  exit 0
fi
if (( $# )); then echo "Expected no arguments or --dry-run" >&2; exit 2; fi
aws sts get-caller-identity --query Account --output text
for key in SiteBucketName ArtifactsBucketName; do
  bucket=$(aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$key'].OutputValue" --output text  )
  if [ -n "$bucket" ] && [ "$bucket" != "None" ]; then
    echo "Emptying s3://$bucket"
    aws s3 rm "s3://$bucket" --recursive
  fi
done
sam delete --stack-name "$STACK" --region "$AWS_REGION" --no-prompts
echo "Deleted $STACK. SAM keeps its own aws-sam-cli-managed-default stack for uploads; delete it in CloudFormation if you no longer use SAM. Check Billing next month to confirm charges stopped."

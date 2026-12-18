#!/usr/bin/env bash
# T4.4: run Amazon Polly once per Hindi demo script through the deployed VoiceFunction,
# twice each, to show the second call reuses the cached MP3 in S3. Costs a few hundred
# characters of Polly. Saves the MP3s for listening to a folder outside the repository.
#   AWS_PROFILE=pehle ./scripts/aws-polly-check.sh [output-folder]
set -euo pipefail
STACK="${PEHLE_STACK:-pehle-demo}"
export AWS_REGION="${AWS_REGION:-ap-south-1}"
OUT="${1:-$HOME/Downloads/pehle-polly}"
mkdir -p "$OUT"

FN=$(aws cloudformation describe-stack-resource --stack-name "$STACK" --logical-resource-id VoiceFunction \
  --query StackResourceDetail.PhysicalResourceId --output text)
BUCKET=$(aws cloudformation describe-stacks --stack-name "$STACK" \
  --query "Stacks[0].Outputs[?OutputKey=='ArtifactsBucketName'].OutputValue" --output text)

for preset in test potato mustard wheat; do
  for attempt in 1 2; do
    aws lambda invoke --function-name "$FN" --cli-binary-format raw-in-base64-out \
      --payload "{\"preset\": \"$preset\"}" "$OUT/$preset.json" >/dev/null
    echo "$preset call $attempt: $(cat "$OUT/$preset.json")"
  done
  key=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["audio_key"])' "$OUT/$preset.json")
  aws s3 cp "s3://$BUCKET/$key" "$OUT/$preset.mp3" --only-show-errors
done
echo "MP3s for listening: $OUT (not committed)"

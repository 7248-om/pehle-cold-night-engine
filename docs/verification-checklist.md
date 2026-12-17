# Pre-Build Verification Checklist

Complete these checks before relying on any external API, AWS service limit, or crop threshold:

- [ ] **Weather API:** Confirm Open-Meteo (or chosen forecast API) provides hourly 2m temperature, dew point, cloud cover, wind speed, and multi-model options for the target coordinates (e.g., Agra region).
- [ ] **Amazon Polly:** Confirm Hindi voice availability (e.g., `Kajal` or `Aditi`) in the chosen AWS region, and test how Polly pronounces Hindi numbers, temperatures, and time ranges.
- [ ] **Strands Agents / Bedrock (Optional):** Confirm model availability and IAM access in the chosen AWS account and region.
- [ ] **Crop Damage Thresholds:** Source `damage_threshold_c` and growth stage guidance from citable agricultural extension sources (e.g., ICAR or state agricultural universities). Label any unsourced number as `"demo placeholder"` on screen.
- [ ] **SNS / India Telephony:** Understand India SMS sender registration / DLT rules; ensure the hackathon demo never depends on live SMS delivery.
- [ ] **Event Rules & Rubric:** Confirm Winter Hacks 2026 submission format, dates, and judging rubric on the official event page.
- [ ] **AWS Free Tier & Budget:** Confirm free-tier limits and set billing alerts for all services used (Lambda, DynamoDB, S3, Polly, Step Functions, EventBridge, API Gateway, Amplify).

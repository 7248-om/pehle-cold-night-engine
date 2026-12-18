# Sydney replay verification

Checked 18 December 2026 against deployed application revision `ea6c531`. The Sydney stack `pehle-direct` reported `UPDATE_COMPLETE`. API Gateway, the Lambda handler, DynamoDB, the S3 bucket and CloudWatch log group all reported successful creation or update. The public [status endpoint](https://825wnn933i.execute-api.ap-southeast-2.amazonaws.com/local/status) returned READY with simulated data. Its shared lobby counts differ from the new forecast-driven replay each visitor starts.

## Reproduce before expiry

Open the [website](https://825wnn933i.execute-api.ap-southeast-2.amazonaws.com) in a new browser profile. Select Show AWS calls. Confirm Sita's advisory, check for one of eight confirmations, then move to midnight. Seven unconfirmed alerts are flagged. At 03:00 race the two volunteers. Check that only one gets B1 and the other is offered B2. At dawn the report should show one reservation and a shortage of twelve blankets.

The hosted browser suite used Chrome. It exercised the full replay, desktop and phone confirmation, four automated accessibility scans and Hindi MP3 decoding with playback advancing past 0.2 seconds. These checks do not measure pronunciation or field effectiveness.

```sh
cd frontend
PEHLE_SITE_URL=https://825wnn933i.execute-api.ap-southeast-2.amazonaws.com npx playwright test --config playwright.hosted.config.js
```

| Suite | Passed |
| --- | ---: |
| Backend unit | 78 |
| Moto integration | 39 |
| Frontend unit | 100 |
| Hosted browser | 8 |

At 00:00 IST on 21 December 2026 the Lambda stops serving the replay. See the [teardown instructions](../aws-deploy.md#direct-https-deployment-for-sydney). Billing alerts do not delete resources.

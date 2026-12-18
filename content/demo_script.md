# Pehle farmer walkthrough · local replay

Start the local app using the README. Sign in as Sita. Choose English for narration or Hindi for the farmer walkthrough. Start a fresh forecast-driven demo at 9:15 PM.

| Time | Show | Narration |
|---|---|---|
| 0:00–0:20 | Message | Sita has three fields and one pump. Tonight, two fields cross the demo alert threshold. What can she do before the cold arrives? |
| 0:20–0:40 | Play the Hindi message. Open it and select See what to do. | Opening a warning records that Sita saw it. Field work is tracked separately. |
| 0:40–1:05 | Show three people, two hours each and one pump from 1 to 7 AM. Save resources and select Make plan. | The planner considers work deadlines, pump availability and overlapping runs. Blank fuel and cover limits are unrestricted. |
| 1:05–1:30 | Show potato cover and the estimated benefit comparison. | The default plan includes covering potatoes by 2 AM. Costs and expected effects are placeholders. |
| 1:30–2:00 | In Demo, advance to midnight. Compare saved and proposed tasks. | The new forecast brings the preparation deadline forward. With three people and one hour remaining, four hours of preparation no longer fit. The updated simulation proposes irrigation. |
| 2:00–2:20 | Recalculate, advance to 8 AM and confirm the simulated work. | The replay records completion separately. The forecast ends at 5 AM, so later conditions remain unknown. |
| 2:20–2:40 | Return to 5 AM, then show AWS calls. | The earlier view hides the later completion. This local demo uses Boto3 with Moto to emulate DynamoDB and S3. |

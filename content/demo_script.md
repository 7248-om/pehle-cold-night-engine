# Pehle hosted walkthrough

> **Out of date:** this describes the version hosted in Sydney, including shelter and blanket dispatch. That feature has been removed from the code. Rewrite before submitting the new flow.

Use the [Sydney demo](https://825wnn933i.execute-api.ap-southeast-2.amazonaws.com) in a fresh browser tab through 20 December IST. After the event use the recording or run `./scripts/demo.sh` locally. Local storage is emulated. The video uses synthetic narration and an Amazon Polly Hindi alert.

| Scene | Show | Point to explain |
| --- | --- | --- |
| Opening | Forecast-driven run, 21:15 IST, **Overview** decision cards | Three audiences use different action thresholds. |
| Farmer | Open **Farmer phone** and play the recorded advisory | Sita reviews the Hindi practice message. |
| Confirmation | Tap हो गया and open **Community** | One of eight confirmations is visible. The screen does not establish a crop outcome. |
| Midnight | Jump to 00:00 and open **Dispatch** | Fifteen available blankets leave twelve outstanding. |
| Reservation | At 03:00 race Isha and Kabir (**Dispatch · Act**) | B1 is reserved once. The second volunteer can choose B2. |
| Dawn | At 05:00 open **Dawn report** | Show confirmations, unmet demand and reservations separately. |
| AWS | Open **Show AWS calls** in the page footer | API Gateway and Lambda serve the replay. S3 holds snapshots and DynamoDB records state. The trace is per Lambda container. |

## Submitting (H6)

- Video: under three minutes, plays in a signed-out browser window.
- Repository: public, opens while signed out, README quick start works.
- Write-up: paste from [submission.md](submission.md); check every claim matches what the video shows.
- Every team member's check-in and AWS Builder Center student verification is confirmed.
- Submit before 22:00 IST Sunday 20 Dec and save the receipt (screenshot or email).

## If something goes wrong

- **No Hindi audio:** the phone shows the full Hindi text instead. Say: "This device has no Hindi voice, so the message is shown as text."
- **A different volunteer wins the race:** read the names from the message on screen. Say: "*Name* reserved it first, so *the other name* is offered B2." Don't assume Isha wins. If B2 is already taken, read the bundle and zone from the message.
- **The server stops:** the banner says the server can't be reached. Restart `./scripts/demo.sh`, press **Start a new run**, then jump back with the story step buttons. Any step can be opened directly.
- **The app won't load at all:** play the backup take, or step through `docs/evidence/` screenshots with the same narration. Then run `backend/showcase.py` in the terminal as the AWS SDK proof.

## Accuracy notes

- In the app's race, the second volunteer reads B1 as taken and gets a 409 conflict before writing, so the AWS panel shows one `TransactWriteItems`. Don't say a transaction was cancelled on screen. The integration tests separately force two stale reads to check that DynamoDB rejects the second write.
- The hosted recording uses a cached Amazon Polly clip. The offline demo may use device speech.
- The simple-view icons have not been tested with farmers.

## Extended cut · 01:43–02:13

| Time | Screen and narration |
|---|---|
| 01:43 | Field plan at midnight. Sita can cover the potatoes. Three pump hours are too few for mustard. |
| 01:51 | Add three pump hours and one crew hour. With six pump hours and seven crew hours the simulated plan includes both crops. |
| 01:59 | Enable Conservative margin. The run extends to seven hours and the pump falls short again. |
| 02:07 | Roadmap slide. Propose comparing the estimates with observations farmers choose to record after sunrise. |

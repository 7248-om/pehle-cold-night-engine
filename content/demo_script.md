# Pehle recording plan · 2 minutes 45 seconds

## Before recording

- Run `./scripts/demo.sh` and open `http://localhost:5173/?story=1` in a fresh browser window, so the run starts at 21:15 with nothing confirmed.
- Browser zoom 125%. Captions on. **Show AWS calls** and **How it runs** sit in the page footer and start closed.
- Keep a terminal ready with `backend/.venv/bin/python backend/showcase.py` as a fallback.
- Say "simulated" whenever you show a result. Never say frost probability, crops or lives saved, messages delivered, deployed on AWS, or AI.

## Script

Each row is one story step. Press **Next →**, or the → key, to move on. The story bar says which screen you are on and what to point at; it never presses a button for you. The rest of each slot is clicking and pauses.

| Time | Story step and what to click | Narration |
| --- | --- | --- |
| 0:00–0:20 | **1. Who acts first?** (Overview). Point at the three decision cards | "On a frost night, a farmer, a shelter and volunteers need different lead times. One cold-night rule would alert all of them at nine. Pehle uses the same simulated forecast but gives each action its own cutoff." |
| 0:20–0:35 | Stay on step 1. Point at each score bar and its black cutoff line | "The farmer acts when the model-agreement score is above twenty percent, shelters above thirty-five, volunteers above half. These are demo cutoffs and agreement scores, not frost probabilities." |
| 0:35–0:55 | **2. Sita's Hindi advisory** (Farmer phone). Press **सुनें · Listen**, then tap **हो गया** | "Sita gets her advisory in Hindi, with a Listen button and one big Done button. She taps Done. That records that she saw it. It is not proof her crop was protected." |
| 0:55–1:12 | **3. Follow-up at midnight** (Community). Point at the next actions and the call list | "By midnight seven farmers haven't replied after a reminder. Pehle ranks who to check on first and says why." |
| 1:12–1:27 | **4. Blanket shortage** (Dispatch · Need). Point at the blanket plan | "Shelters need twenty-seven blankets. Stock covers fifteen. Twelve are still missing, and that gap stays visible. Volunteers can't claim yet; their window opens at three." |
| 1:27–1:55 | **5. Two volunteers, one bundle** (Dispatch · Act). Press **Race Isha and Kabir for B1**, point at the two cards | "At three, two volunteers try to reserve the same bundle. One DynamoDB transaction commits the reservation, the stock change and the receipt together. That's Boto3 against Moto, running locally. The other volunteer is told why and offered B2, going to North fields." |
| 1:55–2:15 | **6. What changed overnight** (Forecast). Walk the cutoff ladder from 21 to 03 | "Each forecast capture moved the scores. The farmer crossed at nine, the shelter at midnight, volunteers at three. One alarm for everyone would have woken them all at nine." |
| 2:15–2:35 | **7. Dawn** (Dawn report). Scroll the report and timeline, then open **How it runs** in the footer | "By dawn the report lists who replied, who still needs a visit and the blanket shortfall. All simulated. How it runs shows what is emulated locally and what the SAM template defines for AWS. Nothing is deployed." |
| 2:35–2:50 | Stay on the report's pilot questions | "Next we'd test the advisory with Hindi-speaking growers, and the cutoffs with shelter coordinators." |

## Recording day (H5)

1. Pull the latest `main` and run `./scripts/demo.sh` on the recording machine.
2. Check the Hindi voice: open the **Farmer phone** screen and press **सुनें · Listen**. If it is silent, plan to use the no-audio line below.
3. Turn on Do Not Disturb, close other apps and browser tabs, and hide bookmarks.
4. Open a **new private window** at `http://localhost:5173/?story=1`, so the run starts at 21:15 with nothing confirmed. Zoom 125%.
5. Rehearse twice with a stopwatch. Note the real time for each row above. Press **Reset demo** between takes.
6. Record the main take, then a backup take. Watch both to the end: audio clear, nothing cut off, under 3:00.
7. Save both files where the whole team can reach them.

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
- The Hindi voice is the device's own speech engine, not Amazon Polly.
- The simple-view icons have not been tested with farmers.

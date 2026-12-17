# Pehle · पहले

**Who should act first on a cold night?** A farmer can review an advisory quickly. A shelter needs time to prepare beds. Sending volunteers to move scarce supplies takes more coordination. A single minimum-temperature alert gives all three the same instruction at the same time.

Pehle replays one night in a fictional community near Khandauli, Agra. It compares a crop or air-temperature screening score with each action’s estimated cost relative to the loss it could avoid. In the Market scenario, farmer review starts at 21:00 IST, shelter preparation at midnight and volunteer pickup at 03:00. The interface shows the first trigger and whether the action window remains open.

Sita reads or hears a Hindi advisory and confirms she reviewed it. The dashboard highlights unanswered alerts. Shelters need 27 more blankets and collection points have 15. The planner shows the remaining gap of 12. When two volunteers try to reserve the same five blankets, only one reservation succeeds and the other volunteer receives an alternative.

A six-step story mode walks through the night. A side-by-side table shows that one cold-night rule would alert everyone at 21:00. A simple farmer view puts the audio first, with icons, a clock for the deadline and one large button. The icons have not been tested with farmers. The coordinator gets ranked next actions with the reason for each. At dawn, a timeline and a night report show who acted when, who still needs a visit and the blanket shortfall. The report also lists what a field pilot would still need to measure.

## AWS implementation

The default local replay uses Boto3, the AWS SDK for Python. It stores and retrieves forecast snapshots through the S3 API and submits conditional DynamoDB transactions covering stock, bundle ownership, claim receipts and audit entries. Moto emulates the services. The SDK walkthrough also starts with an empty alert store. A saved December forecast triggers no alerts. Two evaluations of the synthetic January forecast produce one farmer alert. A panel in the app lists the DynamoDB and S3 calls behind each step. A **How it runs** view marks each step as emulated with Moto, run locally, defined in the SAM template but not deployed, or not built. The repository includes the AWS SAM template, which has not been deployed.

## Evidence and limits

Weather updates, residents, initial messages and deliveries are simulated. The default replay screens ten farmers. Eight receive alerts, while two wheat growers stay below the rule. A separate practice mode uses prefilled messages. Hindi playback uses a local device voice when available. The screening scores and costs need field validation. We have not established agricultural outcomes or deployed a live notification service. Our next field test would ask growers to interpret the advisory and shelter coordinators to review the allocation priorities.

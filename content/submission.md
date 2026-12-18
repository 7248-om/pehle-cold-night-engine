# Pehle · पहले

> **Out of date:** this describes the version hosted in Sydney, including shelter and blanket dispatch. That feature has been removed from the code. Rewrite before submitting the new flow.

[Watch the 2:13 demo with Field plan](https://github.com/7248-om/pehle-cold-night-engine/blob/main/content/Pehle-field-plan.mp4) · [Original 1:43 demo](https://github.com/7248-om/pehle-cold-night-engine/blob/main/content/Pehle-demo.mp4) · [Verification results](https://github.com/7248-om/pehle-cold-night-engine/blob/main/docs/evidence/hosted-replay.md)

**Who should act first on a cold night?** A farmer can review an advisory quickly. A shelter needs time to prepare beds. Sending volunteers to move scarce supplies takes more coordination. A single minimum-temperature alert gives all three the same instruction at the same time.

At midnight, the [Field plan](../docs/field-plan.md) compares three plots on Sita’s farm. With six pump hours and seven crew hours, it includes mustard irrigation. A wider temperature margin makes that run too long. The inputs and rupee estimates are illustrative.

Pehle replays one night in a fictional community near Khandauli, Agra. It compares a crop or air-temperature screening score with each action’s estimated cost relative to the loss it could avoid. In the Market scenario, farmer review starts at 21:00 IST, shelter preparation at midnight and volunteer pickup at 03:00. The interface shows the first trigger and whether the action window remains open.

Sita reads or hears a Hindi advisory and confirms she reviewed it. The dashboard highlights unanswered alerts. Shelters need 27 more blankets and collection points have 15. The planner shows the remaining gap of 12. When two volunteers try to reserve the same five blankets, only one reservation succeeds and the other volunteer receives an alternative.

A six-step story mode walks through the night. A side-by-side table shows that one cold-night rule would alert everyone at 21:00. A simple farmer view puts the audio first, with icons, a clock for the deadline and one large button. The icons have not been tested with farmers. The coordinator gets ranked next actions with the reason for each. At dawn, a timeline and a night report show who acted when, who still needs a visit and the blanket shortfall. The report also lists what a field pilot would still need to measure.

## AWS implementation

[Try the hosted replay](https://825wnn933i.execute-api.ap-southeast-2.amazonaws.com) through 20 December 2026 IST. In Sydney, Amazon API Gateway routes the website and replay requests to AWS Lambda. Lambda reads forecast snapshots from private Amazon S3 storage. A conditional DynamoDB transaction records each reservation and changes inventory together. Select **Show AWS calls** to inspect SDK operations. We used Amazon Polly’s Kajal voice to record six Hindi practice alerts ahead of time. Playback requires no new synthesis request.

The repository includes the deployed AWS SAM configuration in `infra/direct.yaml`. The local replay uses Moto to emulate the storage services after the hosted demo ends.

## Evidence and limits

Weather updates, residents, initial messages and deliveries are simulated. The default replay screens ten farmers. Eight receive alerts, while two wheat growers stay below the rule. A separate practice mode uses prefilled messages. Hindi playback uses a local device voice when available. The screening scores and costs need field validation. We have not established agricultural outcomes or deployed a live notification service. Our next field test would ask growers to interpret the advisory and shelter coordinators to review the allocation priorities.

# Pehle · पहले

Sita has three fields, one pump and a few hours before frost. A warning tells her when the cold might arrive. Pehle helps her decide which field she can prepare in time.

In a simulated night near Khandauli, Sita listens to a Hindi warning and enters the people, hours and pump availability she has tonight. She can also specify limits on covers and diesel. Pehle evaluates field temperatures and crop thresholds, then compares feasible combinations of actions. It screens out conflicting pump runs and checks how much preparation work fits before each deadline.

At midnight, a revised forecast can change the recommendation. Sita sees the original and proposed schedules side by side before replacing the plan. At the morning review she can record individual completed tasks. Rewinding the replay shows what was known at that time.

## Implementation and evidence

The [local walkthrough](demo_script.md) exercises the farmer workflow. The Python backend uses Boto3 with S3 forecast snapshots and conditional DynamoDB writes, emulated locally by Moto. The repository includes a Sydney deployment template and prerecorded Hindi clips made with Amazon Polly. The existing hosted recording predates this workflow.

The weather, people and economic inputs are simulated. Model agreement measures how many forecasts meet a rule. The demo does not establish crop outcomes or financial returns. Agricultural thresholds, action timing, effectiveness and Hindi instructions require local review before field use.

# Pehle · पहले

> **Quick links for judges & reviewers**
> - **102-second narrated farm walkthrough:** https://github.com/7248-om/pehle-cold-night-engine/blob/main/content/Pehle-farm.mp4
> - **Live site on AWS (sign-in needed; new accounts need approval):** https://92ye5wnf18.execute-api.ap-southeast-2.amazonaws.com/?app=live
> - **Try it without an account (local replay):** https://github.com/7248-om/pehle-cold-night-engine/blob/main/README.md
> - **Architecture (hosted replay vs. local live mode vs. optional services):** https://github.com/7248-om/pehle-cold-night-engine/blob/main/docs/architecture.md
> - **Presentation slides (< 3 min):** https://github.com/7248-om/pehle-cold-night-engine/blob/main/docs/slides.md

Sita has three fields, one pump and a few hours before frost. A warning tells her when the cold might arrive. Pehle helps her decide which field she can prepare in time.

In a simulated night near Khandauli, Sita listens to a Hindi warning and enters the people, hours and pump availability she has tonight. She can also specify limits on covers and diesel. Pehle evaluates field temperatures and crop thresholds, then compares feasible combinations of actions. It screens out conflicting pump runs and checks how much preparation work fits before each deadline.

At midnight, a revised forecast can change the recommendation. Sita sees the original and proposed schedules side by side before replacing the plan. If the pump goes down for two hours (`01:00–03:00`), Pehle preserves completed work and split pump windows across unrelated edits, replans the rest, and explains skipped fields in English and Hindi using deterministic solver output.

## Implementation and evidence

- **Earlier hosted replay (Sydney demo):** API Gateway and AWS Lambda served the synthetic replay with Boto3, S3 forecast snapshots and conditional DynamoDB writes (emulated locally by Moto). Amazon Polly voices the Hindi tasks at build time. Expires **21 December 2026 at 00:00 IST** (teardown is separate).
- **Live mode (`/?app=live`):** Accounts, farms and live Open-Meteo forecasts, deployed on AWS in Sydney as its own stack: API Gateway, Lambda, DynamoDB, private S3 storage, EventBridge Scheduler and Amazon SES. The same code also runs on one machine for local use.
- **Recording vs. current `main`:** The [1:42 narrated walkthrough](https://github.com/7248-om/pehle-cold-night-engine/blob/main/content/Pehle-farm.mp4) captures the earlier Sydney demo baseline. Subsequent PRs on `main` added split pump window preservation and “Estimated benefit before diesel” labels (PR #14), interactive resource preview, bilingual deterministic explanations, multi-night planning, persistent offline work and observation suggestions (PR #13), plus the 9-beat guided walkthrough, 360 px polish, reconciled impact dashboard and updated docs/slides (PR #15).
- **Local offline & review:** Schedule and queued completion persist in browser storage across offline reopen, sync once on reconnect, and clear private keys on sign-out. At 8 AM, Sita records visible changes separately for each crop (never a frost diagnosis).

## Boundaries and disclaimers

The weather, people and economic inputs in the replay are simulated. Model agreement counts how many forecast models meet a rule — it is not a frost probability. All benefit figures exclude diesel, shown separately as cash spend. WhatsApp and email open user-reviewed drafts only (with copyable text fallback); cancelling a draft never marks a message as delivered. The demo does not establish crop outcomes or financial returns. Agricultural thresholds, action timing, effectiveness and Hindi instructions require local review before field use.

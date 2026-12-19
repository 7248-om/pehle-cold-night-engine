# Pehle Presentation Slides (Under 3 Minutes)

Every slide distinguishes simulated demo data from real-world deployment. Pair with the **Guided tour** (`?story=1`, 9 beats, ~2m 25s) or the recorded [102-second walkthrough](../content/Pehle-farm.mp4).

---

## Slide 1 · One Farm, One Pump (15s)
- **Hook:** Sita farms three fields (potato, mustard, wheat) sharing one diesel pump on a cold night.
- **Problem:** A blanket cold alarm ignores crop stage, pump hours, and which field needs help first.
- **Label:** Simulated farm replay — fictional personas, placeholder prices, no real notifications sent.

## Slide 2 · Crop-Specific Screening, Not “Frost Probability” (15s)
- Evaluates each field against its crop/stage damage screen and model agreement count (`k/N` models).
- Uses cost-loss cutoff logic to flag which fields cross their screen — never claims a frost probability.
- Crop thresholds remain unchanged placeholders pending local agronomic calibration.

## Slide 3 · Hindi-First Farmer Action (15s)
- Sita receives a short Hindi/English message with deadline and audio playback.
- Tapping **Done** records review only — never claims crops or lives saved.
- Unanswered alerts trigger one reminder and a coordinator follow-up queue at midnight.

## Slide 4 · Scheduling With One Shared Pump (20s)
- Exact bounded solver picks the best feasible combination inside crew and pump hours.
- **First-time view:** Explicitly states *which field gets scheduled, which field waits, and why*.
- Interactive **Compare strategies** lets Sita vary crew and pump hours together and reset without touching the saved plan.

## Slide 5 · Two-Hour Pump Outage & Split Windows (20s)
- Removing `01:00–03:00` keeps completed work, replans unfinished tasks, and records the outage.
- **Phase 1.2 fix:** Editing crew size preserves split windows (`22:00–01:00`, `03:00–07:00` = `7 h`) unless explicitly replaced.
- Changed tasks and moved deadlines display explicit text badges (EN/HI), with restrained transitions honoring `prefers-reduced-motion`.

## Slide 6 · Deterministic Explanations & Multi-Night Context (20s)
- Skipped fields show binding constraint (`crew_only`, `pump_only`, `both_crew_and_pump`, `pump_window`) and smallest solver change in EN & HI.
- Validator rejects rewritten explanations that alter numbers, flip decisions, or add unsupported claims.
- Optional **multi-night comparison** keeps dated forecasts separate (`2026-01-14` demo vs. `2026-12-17` Open-Meteo) and flags missing forecast dates explicitly.
- Optional **farm observations** surface dated prior notes from the same farm without changing crop thresholds.

## Slide 7 · Honest Impact & Cash Reconciliation (15s)
- **Estimated benefit before diesel** (illustrative) is separated from diesel spend (`6 h × 2 L/h × ₹90/L = ₹1,080`, added once).
- **Impact dashboard** compares original vs. revised plan on fields scheduled, pump hours, and estimated cash spending.
- Every figure reconciles identically with the printable farm report and makes no claim about crop losses prevented.

## Slide 8 · Persistent Offline Work & Morning Review (15s)
- Offline schedule and queued completion survive closing and reopening the browser offline.
- Reconnecting syncs each queued completion exactly once; sign-out clears private storage keys.
- At `08:00`, Sita records **visible changes only** (no frost diagnosis) and exports a printable simulated record.

## Slide 9 · Architecture: Three Clear Layers (15s)
See [architecture.md](architecture.md):
1. **Hosted replay (Sydney demo, `infra/direct.yaml`)** — API Gateway → Lambda → S3/DynamoDB, synthetic data, pre-generated Polly MP3s; expires **21 Dec 2026 00:00 IST**.
2. **Local live mode (`/?app=live`, `/v2/*`)** — Real Open-Meteo forecasts, single-machine JSON store, console sign-in codes, EXIF-stripped local photos. *Not deployed on Sydney demo.*
3. **Optional / not deployed** — Full SAM template (`infra/template.yaml`), EventBridge, Step Functions, Amazon SES, runtime Polly, optional WhatsApp Cloud API (off by default), optional Bedrock rewrite (not enabled).

## Slide 10 · Recording Alignment & Next Steps Before Field Pilot (15s)
- **Recording note:** [Pehle-farm.mp4](../content/Pehle-farm.mp4) (102s) shows the earlier Sydney demo baseline. Phase 1.2/1.3 fixes, Phase 2 decision features, and Phase 3 walkthrough/impact polish live in the current `main` source build.
- **Before real-world use:** Local validation of crop thresholds, fluent Hindi review, real-device SMS/WhatsApp testing, hosted live-mode deployment, and farmer comprehension sessions.

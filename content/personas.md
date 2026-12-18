# Researched Personas

> **Credibility rule:** These are researched personas, not validated users, unless direct interviews are conducted and documented.

1. **Farmer (Primary):** Potato grower near Agra with a small plot, a basic phone, and Hindi as preferred language. Needs: what to do, by when, and whether neighbours are acting.
2. **Village / Ward Coordinator (Dashboard User):** Wants to track who has acted, who has not, and follow-up status.

## Fictional replay cast

Load [community.demo.json](../backend/data/community.demo.json) afresh for each run. All people, locations within the cluster and outcomes are simulated. No contact details are required. The starting state at 21:15 IST on 14 January 2026 uses the synthetic frost night for all three zones. Keep it separate from the December forecast. The default run derives alerts from the replay. Only Scripted practice loads all ten seeded alerts.

In Forecast-driven mode Sita (F07, potato) taps Done on A07 to reach one of eight alerts confirmed. Mohan (F08, mustard) leaves A08 unanswered for escalation. Geeta (F09, wheat) has no alert. In Scripted practice, Sita moves the count from six to seven of ten. History contains a simulated false alarm and a correct alert.

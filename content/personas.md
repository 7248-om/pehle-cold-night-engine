# Researched Personas

> **Credibility rule:** These are researched personas, not validated users, unless direct interviews are conducted and documented.

1. **Farmer (Primary):** Potato grower near Agra with a small plot, a basic phone, and Hindi as preferred language. Needs: what to do, by when, and whether neighbours are acting.
2. **Shelter Caretaker / Outreach Worker:** Needs to know which zones will be coldest and roughly how many blankets or beds will be needed.
3. **Volunteer Coordinator:** Has donated stock spread across collection points. Needs a ranked pre-positioning plan before the cold night.
4. **Village / Ward Coordinator (Dashboard User):** Wants to track who has acted, who has not, and follow-up status.

## Fictional replay cast

Load [community.demo.json](../backend/data/community.demo.json) afresh for each run. All people, locations within the cluster, needs and outcomes are simulated. No contact details are required. The starting state at 21:15 IST on 14 January 2026 uses the synthetic frost night for all three zones. Keep it separate from the December forecast. The default run derives alerts from the replay. Only Scripted practice loads all ten seeded alerts.

1. In Forecast-driven mode Sita (F07, potato) taps Done on A07 to reach one of eight alerts confirmed. Mohan (F08, mustard) leaves A08 unanswered for escalation. Geeta (F09, wheat) has no alert. In Scripted practice, Sita moves the count from six to seven of ten. History contains a simulated false alarm and a correct alert.
2. Compare each zone’s estimated new arrivals with unoccupied beds and on-site blankets. Vulnerability runs from 0 to 1, with higher values indicating greater need. Collection point stock is separate from shelter supplies. Bundles partition that stock and must not be added to it.
3. Have Isha and Kabir request B1 at the same time. Either may win. Offer B2 to the other volunteer. The scenario holds request examples only. Confirmation, escalation and atomic claim processing are separate implementation tasks.

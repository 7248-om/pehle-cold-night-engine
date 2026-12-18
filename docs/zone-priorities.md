# Shelter priorities in the simulated replay

> **Retired.** Shelter and blanket dispatch was removed on 18 December 2026. This page is kept as a record of how it worked.

Open **Dispatch**. The demo ranks local needs before transfers. The score is an illustrative planning aid with no field validation.

For each zone, assume each expected new arrival needs one bed and one blanket. Sum free beds across local shelters, counting at least zero free beds per shelter. Separately sum available on-site blankets. Subtract each supply from arrivals and clamp each shortage at zero. Collection stock and claimed bundles remain separate until delivery. Surplus in one zone cannot automatically cover another.

| Zone at 21:15 IST | Arrivals | Free beds | On-site blankets | Beds short | Blankets short | Score |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Market | 22 | 8 | 5 | 14 | 17 | 64 |
| North fields | 14 | 8 | 4 | 6 | 10 | 52 |
| Canal road | 6 | 9 | 7 | 0 | 0 | 22 |
| Total | 42 | 25 | 16 | 20 | 27 | |

## Scoring rule

- E is the shared replay air exposure signal (`zone_p_event`) on a 0–1 scale. It uses 2 m air temperature and stays independent of the selected farmer’s crop.
- V is the fictional zone vulnerability score on a 0–1 scale.
- G is the sum of bed and blanket shortfalls divided by twice the expected arrivals. Set G to zero for zero arrivals.

Round **30 × E + 30 × V + 40 × G** to the nearest integer. The capacity gap gets the largest weight because the demo prioritizes unmet local needs. High (red) begins at 65, moderate (amber) at 40, and low (green) covers 0–39. Sort by descending score, then larger bed gap, larger blanket gap and ascending zone ID. A low score can still have a shortage, so the dispatch view always shows both quantities.

Run `node --test frontend/tests/zoneRanking.test.js` from the repository root.

## Blanket distribution plan

The dispatch screen combines the current replay decision with collection stock and fixed bundle routes. The first shelter or volunteer crossing opens the plan. In the Market replay the shelter crossing starts preparation at midnight IST, volunteer pickup opens at 03:00 and the plan becomes review-only at 05:00. The scripted claim controls remain available independently for testing.

For each ranked zone, credit claimed bundles first because their stock was deducted at claim time. Then allocate whole available bundles only if both the pickup point and the destination gap can accommodate the full quantity. The demo has one blanket size. A recommendation does not write inventory. Only deliveries should reduce the physical shelter shortage.

| Pickup | Bundles | Destination | Planned blankets | Still needed after delivery |
| --- | --- | --- | ---: | ---: |
| Market hall | B1, B3 | Market | 10 | 7 |
| Canal depot | B2 | North fields | 5 | 5 |

The replay starts with 15 blankets for a gap of 27. No route is needed for Canal road. Run `node --test frontend/tests/*.test.js` to verify planning with constrained stock.

## Competing claims

Start a fresh replay, open **Dispatch**, advance to 03:00 IST and select **Race Isha and Kabir for B1**. The browser sends two requests. One volunteer gets B1, Market hall stock falls from 10 to 5, and the other volunteer gets a 409 with an option to accept B2. Accepting B2 takes Canal depot from 5 to 0. Both are reservations until delivered.

The local HTTP server handles requests sequentially. The DynamoDB emulator test synchronizes two independent reads before executing the conditional transactions in sequence. The lightweight store uses an in-process inventory lock. Live AWS concurrency remains unverified.

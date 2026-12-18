# Field plan

Scope A follows the 18 December decisions on feature/field-plan. Baseline at 222cc83 on 18 December 2026 passed 78 unit, 39 integration and 108 Node checks. Chrome passed 13 browser checks, skipped the hosted audio test and timed out on mobile reset. The mobile case passed on isolated rerun. The original replay checks cover the first alert, confirmation, midnight shortage, B1 race and dawn totals.

## Reproduce the midnight comparison

Open Field plan at 00:00 IST. The default six crew hours and three pump hours allow a cover on A (₹46,500 illustrative net benefit). The exact and greedy results tie here. Add three pump hours, then one crew hour. The planner now includes irrigation on B (₹68,400 combined). Turn on Conservative margin. The seven-hour run exceeds the six-hour pump budget. C has no qualifying window. These are synthetic comparisons. No equipment starts and no field outcome is observed.

## Calculation

1. Use the latest capture available at the replay time. Fill gaps between observations linearly per model, without extrapolation. Subtract the existing radiative adjustment and an illustrative pooling term from air temperature. Pooling in °C equals 2 × depression × max(0, 1 − wind_kmh / 10) × (1 − cloud_pct / 100).
2. Compare the hourly median field temperature with the crop-stage threshold from the demo rules. The optional margin raises that threshold by the larger of 0.5 °C and half the hourly model range. Keep consecutive samples meeting the minimum exposure and bridge a single missing hour between qualifying groups. Window ends show the last qualifying sample.
3. Span the first through last window in one irrigation run, allowing an hour before and after, at least two hours total, bounded by 21:00–07:00. The comparison with pumping for ten hours assumes 2 L/h and ₹90/L. It applies to the irrigation scenario even when the solver selects cover. Fields past the proposed start are excluded from both actions.
4. Score each field by the share of models with a qualifying window, rounded to thousandths. This measures agreement only. Multiply value by that fraction and action effectiveness, round down to whole rupees and subtract action cost. Enumerate up to ten fields with at most one positive option each, subject to aggregate crew and pump hours. Break ties by lower crew use, field IDs and action names. Compare with benefit per crew hour and re-solve with one extra hour of each resource separately.

## Placeholder inputs and limits

All values in [the fixture](../backend/data/fields.demo.json) are illustrative, including plot locations, stages, area, economics and capacity. B and C costs and staffing were chosen for this demo.

| Plot | Crop and stage | Acres | Depression | Value | Irrigate ₹ / crew h | Cover ₹ / crew h |
|---|---|---:|---:|---:|---:|---:|
| A low | Potato, green foliage | 1 | 1 | ₹60,000 | 400 / 2 | 1,500 / 4 |
| B middle | Mustard, pod filling | 0.75 | 0.4 | ₹45,000 | 600 / 3 | 2,000 / 5 |
| C high | Wheat, flowering | 0.5 | 0 | ₹30,000 | 800 / 4 | 2,500 / 6 |

The assumed effects are 50% for irrigation and 80% for cover. The solver budgets total hours without checking simultaneous runs, water supply, travel or equipment. The cover option uses no pump. The planner has no local sensor calibration. Seek local agronomic review before any field use.

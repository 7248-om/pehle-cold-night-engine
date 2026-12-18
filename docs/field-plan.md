# Field plan

## Saved schedule

Open Sita’s message first. Save people, hours per person, a pump interval and optional cover and diesel limits. The saved planner checks cumulative preparation work at each deadline, assuming work can be divided between people. One pump can serve one field at a time. Irrigation must fit entirely inside the available window. A cover has its own deadline based on the first qualifying hour and the cover lead time.

The 8 AM review records reported completion. No later weather is inferred after the final 5 AM observation. A newer capture can trigger a read-only proposal for unfinished work. Completed tasks retain their timestamps and use their original work, pump, cloth and fuel allowances. Resource editing locks after the first completion. The morning review stores one observation per plot independently of the work log.

## Reproduce the midnight comparison

Use the separate what-if controls in My field at 00:00 IST. The default six crew hours and three pump hours allow a cover on A (₹46,500 illustrative net benefit). The exact and greedy results tie here. Add three pump hours, then one crew hour. The planner now includes irrigation on B (₹68,400 combined). Turn on Conservative margin. The seven-hour run exceeds the six-hour pump budget. C has no qualifying window. These are synthetic comparisons. No equipment starts and no field outcome is observed.

## Calculation

1. Use the latest capture available at the replay time. Fill gaps between observations linearly per model, without extrapolation. Subtract the existing radiative adjustment and an illustrative pooling term from air temperature. Pooling in °C equals 2 × depression × max(0, 1 − wind_kmh / 10) × (1 − cloud_pct / 100).
2. Compare the hourly median field temperature with the crop-stage threshold from the demo rules. The optional margin raises that threshold by the larger of 0.5 °C and half the hourly model range. Keep consecutive samples meeting the minimum exposure and bridge a single missing hour between qualifying groups. Window ends show the last qualifying sample.
3. Span the first through last window in one irrigation run, allowing an hour before and after, at least two hours total, bounded by 21:00–07:00. The comparison with pumping for ten hours assumes 2 L/h and ₹90/L. It applies to the irrigation scenario even when the solver selects cover. Check the relevant deadline separately for each action.
4. Score each field by the share of models with a qualifying window, rounded to thousandths. This measures agreement only. Multiply value by that fraction and action effectiveness, round down to whole rupees and subtract action cost. Enumerate up to ten fields with at most one positive option each, subject to aggregate crew and pump hours. Break ties by lower crew use, field IDs and action names. Compare with benefit per crew hour and re-solve with one extra hour of each resource separately.

## Placeholder inputs and limits

All values in [the fixture](../backend/data/fields.demo.json) are illustrative, including plot locations, stages, area, economics and capacity. B and C costs and staffing were chosen for this demo.

| Plot | Crop and stage | Acres | Depression | Value | Irrigate ₹ / crew h | Cover ₹ / crew h |
|---|---|---:|---:|---:|---:|---:|
| A low | Potato, green foliage | 1 | 1 | ₹60,000 | 400 / 2 | 1,500 / 4 |
| B middle | Mustard, pod filling | 0.75 | 0.4 | ₹45,000 | 600 / 3 | 2,000 / 5 |
| C high | Wheat, flowering | 0.5 | 0 | ₹30,000 | 800 / 4 | 2,500 / 6 |

The assumed effects are 50% for irrigation and 80% for cover. The independent what-if controls use total hours and exclude overlapping pump runs. Neither mode models travel, water supply or equipment failure. The cover option uses no pump. The planner has no local sensor calibration. Seek local agronomic review before any field use.

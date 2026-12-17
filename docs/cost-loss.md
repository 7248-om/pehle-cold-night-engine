# How Pehle decides when to act

All scores and weights are **demo heuristics**. The score describes model agreement under the [screening rules](crop-evidence.md). It has no local probability calibration.

## From a forecast to p

1. For each farmer, count a model once if its adjusted temperature reaches the crop boundary and satisfies the stage’s duration rule. For flowering wheat, the two-hour span must occur within one model.
2. For shelters and volunteers, count a model once if its minimum 2 m air temperature reaches the configured zone boundary or lower. Changing crops leaves this score unchanged.
3. With multiple models, divide the number meeting the rule by the total model count. Models have equal weight. With one model, assign 0.75 for a hit, 0.35 for a miss within 1.5°C above the boundary, and 0.05 for a warmer miss. A duration-dependent crop with no qualifying exposure gets zero even with one model.
4. Compare p strictly against C/L. The uncertainty rating is separate. WATCH can coexist with an alert.

## Choosing the weights

C represents the relative cost of taking action. L represents the avoidable loss if the event occurs and no action is taken. Use a common scale within each pair. The simplified model triggers when p × L exceeds C. Equality leaves the alert off. C must be nonnegative, L positive and p within [0, 1]. A ratio of one or higher never triggers.

The [crop catalogue](../backend/data/crops.json) supplies farmer defaults for each crop and stage. [Demo policy](../backend/data/cost_loss.demo.json) supplies shelter and volunteer defaults and optional zone overrides. Supply both weights together. For a farmer, match zone, crop and stage exactly. For other audiences match zone and audience only. Unspecified overrides inherit defaults. The handler uses the event zone, then the forecast zone, then the configured default. Unknown zones fail explicitly. The configuration loads at process startup.

## Replaying the synthetic night

The January fixture gives one qualifying model out of three for both potato foliage and the demo zone air boundary. The table rounds for display only.

| Zone | Action | C | L | C/L | p | Alert |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| Market | Farmer review | 0.20 | 1.00 | 20% | 33.33% | Yes |
| Market | Shelter preparation | 0.35 | 1.00 | 35% | 33.33% | No |
| Market | Move volunteer stock | 0.45 | 0.90 | 50% | 33.33% | No |
| North fields | Shelter preparation | 0.30 | 1.00 | 30% | 33.33% | Yes |

North fields uses the same synthetic weather. Its lower illustrative preparation cost changes the shelter decision. This example demonstrates configuration sensitivity. It does not estimate real local costs.

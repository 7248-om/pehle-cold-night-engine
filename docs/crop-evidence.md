# Frost screening references for Khandauli

Reviewed 17 December 2026. These references support a demonstration. None establishes a locally validated injury prediction for Agra. The [catalogue](../backend/data/crops.json) distinguishes sourced reference temperatures from placeholder numbers. All cost and loss weights are illustrative.

| Crop and stage | Evidence | How Pehle uses it |
| --- | --- | --- |
| Potato with green foliage | [Iowa State University Extension](https://yardandgarden.extension.iastate.edu/how-to/cold-and-freeze-damage-garden-plants) describes shoot injury below 32°F. | Use 0°C as a conservative screening boundary including equality. This concerns leaves, not tubers or a flowering-specific threshold. |
| Indian mustard during pod filling | [Niwas and Khichar, MAUSAM](https://mausamjournal.imd.gov.in/index.php/MAUSAM/article/view/1179) identify seed injury during pod development and discuss light irrigation a day ahead. A [Hisar field study](https://www.gcirc.org/fileadmin/documents/Proceedings/IRCWuhan2007vol2/398-400.pdf) assessed genotypes after four freezing nights. | The field temperatures do not establish a single injury cutoff. Keep +1°C labelled as a demo placeholder. Seek local guidance on irrigation suitability. |
| Wheat at flowering | [University of Kentucky Extension, AGR-253, table 1](https://publications.mgcafe.uky.edu/sites/publications.ca.uky.edu/files/AGR253.pdf#page=1) lists 30°F at flowering with at least two hours of exposure. [Kansas State Extension](https://eupdate.agronomy.ksu.edu/eupdates/eUpdate042221.pdf#page=16) describes anther injury. | (30 − 32) × 5/9 ≈ −1.1°C. Apply only to flowering. Do not infer injury from one hourly minimum. |

## Crop decision panel

The Cost-Loss Screen shows **Why this crop decision?** for the selected farmer. It reuses the engine's hourly flags, including the per-model exposure count for wheat, so the panel and the score always agree. It lists how many models meet the crop rule, the current score against the audience cutoff, and each model's coldest adjusted hour.

With three or more models, a leave-one-out preview recomputes the score without one model and reports whether the decision would change. It stops at two models because one remaining model uses the separate single-model fallback. The preview is read-only. Saved alerts stay unchanged. It shows dependence on one model, not forecast skill. `node --test frontend/tests/cropEvidence.test.js` checks the counts and the strict p > C/L cutoff.

## Limits for later work

The engine compares a model-adjusted minimum with a temperature boundary. Forecast air temperature at 2 m and actual plant temperature can differ. Before issuing advice, validate against local varieties and field measurements, and obtain a mustard threshold. Treat all results as demonstration screens until then. Action templates are editorial prompts for review, not validated treatment instructions.


## Hourly demo scoring

Each model reports the 2 m air temperature, estimated cooling, adjusted temperature and signed margin above the crop boundary. Cooling uses the existing illustrative weighted rule (50% cloud, 35% wind, 15% dew-point gap, up to 1.8°C). Hourly HIGH requires the crop rule to be met. WATCH covers a margin within 1.5°C above the boundary or insufficient cold duration. Other hours are LOW.

For wheat, three consecutive hourly readings at or below the boundary span two hours. A gap or warmer reading resets the count. Each model must qualify independently. Samples cannot establish continuous exposure between readings. With no qualifying model the event score is zero, meaning no qualifying forecast in the sample. A brief dip still shows WATCH.

The nightly effective minimum is the mean of model minima. The worst hour identifies the lowest adjusted reading across models. The lowest raw air temperature may occur at a different hour. The nightly rating also considers model spread. Hourly explanations and the estimated event score serve different purposes.

The chart’s air cutoff and the single-alarm comparison use raw 2 m minima against a configurable `zone_threshold_c` (1.5°C demo default). This is a planning assumption without local validation. Neither crop choice nor estimated leaf cooling changes that signal.

## Forecast uncertainty and alert sensitivity

The nightly band spans the smallest to largest model minimum. Crop scoring uses adjusted temperatures and zone scoring uses 2 m air temperatures. A model range describes disagreement and has no statistical coverage guarantee. With just one model, Pehle displays an assumed ±1.5°C band. This fallback cannot establish disagreement.

For the demo, a spread of **2.5°C or more** sets the nightly rating to WATCH before applying the usual margin rules. The cutoff is illustrative. Individual hourly readings retain their own ratings. For example, with a 0°C crop boundary, both pairs below have a mean minimum of −1°C.

| Model minima | Width | Night rating |
| --- | --- | --- |
| −1.10°C and −0.90°C | 0.20°C | HIGH |
| −2.25°C and +0.25°C | 2.50°C | WATCH |

WATCH flags uncertainty. Cost-loss decisions still compare each audience’s event score with its threshold. For each active decision, the engine tests warming every hourly air temperature and dew point together in 0.5°C increments up to 5°C. Wind, cloud and dew-point gap stay fixed. It reports the first tested change that clears the alert, or states that the alert persists. These hypothetical scenarios do not predict a change in weather. Uniform warming can clear an alert while disagreement keeps the rating at WATCH.

## Field plan action profiles

Both profiles in [fields.demo.json](../backend/data/fields.demo.json) have source **placeholder**. The assumed 50% irrigation and 80% cover effects, lead and buffer times, pump rate and minimum duration have no local trial evidence. See the [full input table](field-plan.md). Crop references do not establish these assumptions.

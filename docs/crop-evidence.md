# Frost screening references for Khandauli

Reviewed 17 December 2026. These references support a demonstration. None establishes a locally validated injury prediction for Agra. The [catalogue](../backend/data/crops.json) distinguishes sourced reference temperatures from placeholder numbers. All cost and loss weights are illustrative.

| Crop and stage | Evidence | How Pehle uses it |
| --- | --- | --- |
| Potato with green foliage | Queensland’s [Potato information kit, “Prevent frost damage”](https://era.daf.qld.gov.au/1658/4/3grow-potato.pdf#page=19) describes injury to leaves below freezing. | Use 0°C as a conservative screening boundary including equality. This concerns leaves, not tubers or a flowering-specific threshold. |
| Indian mustard during pod filling | [Niwas and Khichar, MAUSAM](https://mausamjournal.imd.gov.in/index.php/MAUSAM/article/view/1179) identify seed injury during pod development and discuss light irrigation a day ahead. A [Hisar field study](https://www.gcirc.org/fileadmin/documents/Proceedings/IRCWuhan2007vol2/398-400.pdf) assessed genotypes after four freezing nights. | The field temperatures do not establish a single injury cutoff. Keep +1°C labelled as a demo placeholder. Seek local guidance on irrigation suitability. |
| Wheat at flowering | [University of Kentucky Extension, AGR-253, table 1](https://publications.ca.uky.edu/sites/publications.ca.uky.edu/files/AGR253.pdf#page=1) lists 30°F at flowering with at least two hours of exposure. [Kansas State Extension](https://eupdate.agronomy.ksu.edu/eupdates/eUpdate042221.pdf#page=16) describes anther injury. | (30 − 32) × 5/9 ≈ −1.1°C. Apply only to flowering. Do not infer injury from one hourly minimum. |

## Limits for later work

The engine compares a model-adjusted minimum with a temperature boundary. Forecast air temperature at 2 m and actual plant temperature can differ. Before issuing advice, validate against local varieties and field measurements, obtain a mustard threshold, and check sustained exposure in Task 08. Treat all results as demonstration screens until then. Action templates are editorial prompts for review, not validated treatment instructions.

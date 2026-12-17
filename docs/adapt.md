# Adapt Pehle to Your Village

This guide explains which configuration files hold village, crop, shelter, stock, and cost-loss data in Pehle, what each field means, and what checks to run after editing them.

> [!IMPORTANT]
> All thresholds, cost/loss weights, and weather captures in this repository are **demo placeholders** for a simulated Khandauli replay. Before using any numbers in a real community, review crop boundaries with local agricultural extension advisers and review cost-loss cutoffs with local shelter coordinators and volunteers. See [crop evidence](crop-evidence.md), [decision rule](cost-loss.md), and [verification checklist](verification-checklist.md).

## 1. Where the configuration files live

| File | What it configures |
| --- | --- |
| [backend/data/community.demo.json](../backend/data/community.demo.json) | Zones, farmers, shelters, collection points, blanket stock, delivery bundles, volunteers, and demo replay fixtures |
| [backend/data/crops.json](../backend/data/crops.json) | Crop and growth-stage cold rules, damage boundaries, exposure durations, Hindi/English template hooks, and default farmer `C`/`L` weights |
| [backend/data/cost_loss.demo.json](../backend/data/cost_loss.demo.json) | Default `shelter` and `volunteer` cost-loss weights and per-zone overrides |
| [backend/data/sample_forecast_snapshot.placeholder.json](../backend/data/sample_forecast_snapshot.placeholder.json) | Multi-model overnight hourly weather inputs for offline replay |
| [backend/data/khandauli.forecast.json](../backend/data/khandauli.forecast.json) | Packaged Open-Meteo capture for Khandauli (`27.32, 78.08`, 17–18 Dec 2026) |

## 2. Village data (`community.demo.json`)

### Top-level fields

- `forecast_file`: Forecast JSON filename in `backend/data/` used to match `forecast_zone_id`.
- `forecast_zone_id`: Primary `zone_id` evaluated by the replay forecast.
- `as_of`: Offset-aware ISO-8601 starting replay timestamp (e.g. `2026-01-14T21:15:00+05:30`).

### `zones`

Each zone represents a hamlet or service area:

- `zone_id`: Unique ID (e.g. `agra-khandauli-01`), referenced by farmers, shelters, collection points, bundles, and `cost_loss.demo.json`.
- `name`: Display name shown in the UI (e.g. `Market`, `North fields`).
- `lat`, `lon`: Approximate coordinates for the zone.
- `population`: Estimated population for context.
- `vulnerability_score`: Number from `0` to `1` (`0 <= vulnerability_score <= 1`) used in zone priority ranking (`30` points weight) and coordinator follow-up ordering.
- `people_needing_shelter`: Expected overnight arrivals (`>= 0`) used to compute bed and blanket shortfalls.

### `farmers`

Keep fictional names for demos and do **not** store real phone numbers, emails, or contact handles:

- `farmer_id`: Unique ID (e.g. `F01`).
- `name`: Display name.
- `zone_id`: Must match an entry in `zones`.
- `language`: Locale code (e.g. `hi-IN`).
- `crop`, `stage`: Must match a `(crop, stage)` pair defined in `crops.json`.

### `shelters`

- `shelter_id`: Unique ID (e.g. `S1`).
- `zone_id`: Must match `zones`.
- `beds_total`, `beds_occupied`: Integer counts with `0 <= beds_occupied <= beds_total`.
- `blankets_available`: Blankets currently on site at the shelter (`>= 0`).

### `collection_points`, `stock`, and `bundles`

- `collection_points`: `{ point_id, name, zone_id }` for supply depots.
- `stock`: `{ point_id, item_type, size, quantity }` holding current depot inventory.
- `bundles`: `{ bundle_id, point_id, destination_zone_id, item_type, size, quantity, status }` defining volunteer-claimable packs (e.g. 5 blankets per bundle). In the starter fixture, bundle quantities per `(point_id, item_type, size)` match the `stock` totals and start with `status: "available"`.
- `volunteers`: `{ volunteer_id, name }` for dispatch profiles.

## 3. Crop screening rules (`crops.json`)

Each entry in `crops` defines one `(crop, stage)` rule:

- `crop`, `stage`: Identifier pair referenced by `farmers`.
- `damage_threshold_c`: Effective leaf temperature cutoff in °C (`<=` this value meets the rule).
- `minimum_exposure_hours` (optional): Consecutive hourly readings required at or below `damage_threshold_c` (for example, `2` hours for flowering wheat).
- `cost_weight`, `loss_weight`: Default farmer `C` and `L` weights on a common scale (`C >= 0`, `L > 0`). Action triggers strictly when `p > C / L`.
- `is_demo_placeholder`, `source`, `evidence`: Documentation of where the threshold came from and whether it is a placeholder.
- `action_templates`: Advisory guidance lines; remind growers to consult local extension guidance.

## 4. Cost-loss cutoffs (`cost_loss.demo.json`)

- `default_zone_id`: Fallback `zone_id` if an event omits a zone.
- `defaults`: Default `{ cost_weight, loss_weight }` for `shelter` and `volunteer` audiences.
- `zones`: Optional per-`zone_id` overrides:
  - `shelter` or `volunteer`: `{ cost_weight, loss_weight }`
  - `farmer`: nested `{ "<crop>": { "<stage>": { "cost_weight": ..., "loss_weight": ... } } }`

> [!WARNING]
> Cutoffs (`C/L`) are **not** universal constants. Local preparation costs, false-alarm tolerance, and avoidable losses differ by village and crop—review every `C` and `L` pair with local coordinators and farmers before applying them outside a replay.

## 5. Forecast inputs

To test against another location's weather (for example via Open-Meteo), replace the `lat`/`lon` query parameters and capture hourly entries (`hour` with timezone offset, `temp_2m_c`, `dew_point_c`, `cloud_cover_pct`, `wind_speed_kmh`) across the nine overnight hours (`21:00` to `05:00` IST). Both `gfs_global` and `icon_global` (or multiple named models) must supply ordered hourly readings.

## 6. Verify your edits

After updating any JSON fixture, run the offline consistency and engine checks from the repository root:

```sh
backend/.venv/bin/python -m unittest backend/tests/test_community.py backend/tests/test_cost_loss.py -v
```

On Windows PowerShell:

```powershell
backend\.venv\Scripts\python.exe -m unittest backend/tests/test_community.py backend/tests/test_cost_loss.py -v
```

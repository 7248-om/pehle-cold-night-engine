# DynamoDB Data Model Sketch

Supports either a single-table design or small set of focused entity tables.

## Entities & Key Fields

| Entity | Key Fields | Notes |
| --- | --- | --- |
| **Village / Zone** | `zone_id`, `lat`, `lon`, `population`, `vulnerability_score` | Forecast lookup & shelter need scoring |
| **Farmer** | `farmer_id`, `zone_id`, `language`, `crop`, `stage`, `contact` | Collect minimal contact data with consent |
| **Crop Rule** | `crop`, `stage`, `damage_threshold_c`, `source`, `cost_weight`, `loss_weight` | Sourced from extension guidance; never invented |
| **Forecast Snapshot** | `zone_id`, `fetched_at`, `source`, `per_model_hourly_values` | Keep source & timestamp for freshness display |
| **Risk Result** | `zone_id`, `night`, `hourly_risk`, `uncertainty_band`, `p_event` | Stored for explainability & sensitivity line |
| **Alert** | `alert_id`, `audience`, `send_time`, `status`, `audio_key`, `idempotency_key` | Idempotency key prevents duplicate alerts |
| **Confirmation** | `alert_id`, `farmer_id`, `confirmed_at` | Feeds community dashboard & stops Step Functions escalation |
| **Stock** | `point_id`, `item_type`, `size`, `quantity` | Quantity updated via conditional write |
| **Claim** | `bundle_id`, `volunteer_id`, `status` | Conditional write (`status = available`) prevents double-claiming |
| **Audit Log** | `event_id`, `event`, `actor`, `timestamp` | Append-only trail from donation/alert to delivery |

## Concurrency & Idempotency Guarantees

- **Double-claim protection:** Claim updates use a DynamoDB `ConditionExpression` requiring `status = :available`. If two volunteers tap claim simultaneously, one succeeds and the second receives a friendly reroute to the next available bundle.
- **Duplicate alert prevention:** Alerts carry a deterministic `idempotency_key` (e.g., `zone_id#night#audience#farmer_id`) checked via `attribute_not_exists(idempotency_key)`.

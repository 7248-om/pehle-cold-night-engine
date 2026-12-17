# Pehle DynamoDB design

The [SAM table](template.yaml) uses string keys `pk` and `sk` with on-demand billing. One replay run holds one community, one local night, and one fixed version of the rules. This design targets the ten-farmer demo. It needs no secondary index. Revisit partitioning and per-zone queries before expanding to large communities.

## How the records fit together

```mermaid
flowchart LR
    Start["Coordinator + request ID"] --> Run["Run R1 · one night"]
    Run --> Zone["Zone and profiles"]
    Run --> Forecast["Forecast captures"]
    Forecast --> Decision["Decisions by zone and stage"]
    Zone --> Decision
    Decision --> Guard["One alert per recipient"]
    Guard --> Alert["A07 · Sita"]
    Alert --> Done["Confirmation"]
    Done --> Board["Dashboard"]
    Decision --> Plan["Shelter and dispatch plan"]
    Zone --> Plan
    Plan --> Bundle["B1 · 5 blankets"]
    Bundle --> Claim["One claim"]
    Stock["P1 · available stock"] --> Claim
    Claim --> Audit["Audit events"]
    Alert --> Audit
    Done --> Audit
```

## Addressing and query map

All rows below use `pk = RUN#R1` in the example. Each sort key segment after the type is a variable, except META. [Run.key and Run.item](../backend/src/pehle_engine/storage.py) define the exact field names. Use server-issued identifiers with letters, digits, dots, underscores or hyphens, up to 128 characters. The separator `#` is reserved. Use the IST evening date as the night, even after midnight. Encode instants in sort keys as UTC with six fractional digits, e.g. `2026-01-14T15:30:00.000000Z`.

| Sort key example | Stored data | Read path |
| --- | --- | --- |
| `META` | Owner, scenario, night, clock, revision, state, rules version and cost policy | Get before authorizing any run access |
| `FARMER#F07` | Zone, display name, crop, stage, language | Get for decisions and ownership checks. Query FARMER for the coordinator roster |
| `VOLUNTEER#V1`, `COORDINATOR#C1` | Display name, role and assigned zones | Get by authenticated principal |
| `CROP#potato#green_foliage` | Boundary, exposure duration, evidence, template and weights | Get by farmer crop and stage |
| `ZONE#agra-khandauli-01` | Location, vulnerability, population, expected arrivals and forecast zone | Query ZONE for map. All demo zones use the same weather location |
| `FORECAST#agra-khandauli-01#T` | Source, fetch and issue times, simulation flag, immutable S3 object key and checksum | Latest capture at or before clock for forecast zone |
| `DECISION#agra-khandauli-01#potato#green_foliage#T` | Forecast reference, policy version, risk, band, three scores, reasons, crossings and windows | Latest decision by target zone, crop and stage |
| `ONCE#2026-01-14#agra-khandauli-01#farmer#F07` | Public alert ID for this logical notification | Get on retry, regardless of generated alert ID |
| `ALERT#A07` | Owner, status, send time, audio key, action window, decision reference | Get for phone and workflow. Query ALERT for dashboard |
| `CONFIRM#A07` | Farmer and first confirmation time | Get on retry or Query CONFIRM for reconciliation |
| `HISTORY#2026-01-04#F07` | One outcome per past night and farmer, simulated flag | Query HISTORY in descending order |
| `SHELTER#S1` | Zone, occupied and total beds, blankets on site | Query SHELTER and group by zone |
| `POINT#P1`, `STOCK#P1#blanket#adult` | Pickup location and remaining units per product and size | Query POINT and STOCK. Get exact stock row for a bundle |
| `PLAN#T` | Ranked zones, shortfalls, dispatch assignments and simulation flag | Latest plan at or before clock |
| `BUNDLE#B1` | Pickup point, product, size, quantity, destination, status and assignee | Query BUNDLE for dispatch. Get before claiming |
| `CLAIM#B1` | Winner, original claim time and status | Get for retry or conflict. Query CLAIM for coordinator |
| `AUDIT#T#claimed.B1` | Actor, entity, event and timestamp | Query AUDIT in timestamp order. Give repeatable event types a distinct operation ID |

Here T is the capture time for forecasts, decisions and plans, or the event time for audit rows. Store large forecast and audio objects under run-specific S3 paths. Store no credentials or phone numbers in demo records. Convert JSON decimals to Decimal before boto3 writes.

### Query rules

- Use `GetItem` with both keys for a single row. For lists use `Run.collection(kind)`, which requests a strongly consistent [Query](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_Query.html) by exact partition and type prefix. Follow LastEvaluatedKey until exhausted. No table scans.
- Use `Run.latest("FORECAST", as_of, zone_id=...)` or the corresponding DECISION or PLAN query. Bound the range from the type and scope prefix through the inclusive clock time, descending, limit one. Empty means unavailable. Never substitute a future capture. Check that derived results reference the selected capture before returning them.
- The dashboard joins the small roster and farmer alerts by ID. Count distinct confirmed farmers. Show pending, reminded and flagged separately. An unsent alert is not a pending confirmation. Keep scripted history distinct from this run’s actual actions.
- Live dispatch reads current bundle and stock rows. Bundles partition inventory. Shelter supplies are separate. Suggestions on conflict must still pass the same claim transaction when tapped.

## Replay lifecycle and isolation

1. For POST /runs, use the sole external key `OWNER#C1 / REQUEST#start-1` from `request_key`. Atomically put this mapping (run ID and request fingerprint) and a new run’s META in SEEDING state, both conditional on absence. Resolve retries to the original ID. Reject reuse with a different fingerprint.
2. Seed the [community](../backend/data/community.demo.json) by deterministic keys. Create ONCE rows for scripted alerts too. Mark READY only after seed checks succeed. On interruption resume missing rows under SEEDING. A reset uses a fresh request and run ID. Never overwrite another run.
3. Authorize against the owner or assigned profile before resolving a request. Use the server-bound run ID for every key. Freeze the rules per run. Write each forecast, decision and plan once per capture. Advance the clock with a conditional revision check to prevent stale writers.
4. Backward scrubbing is a read-only preview. Select forecast and decision versions as of the preview time. Reconstruct mutable state from the initial seed and audit deltas through that time, or hide that view until reconstruction is implemented. Never expose current confirmations or claims as past events. Resume writes at the live replay cursor. Reset to branch into a different run.
5. For teardown, mark the run CLOSED, stop scheduled work, and remove only rows and S3 objects scoped to that run. Retain the request mapping as a closed-run marker through the retry period.

## Write guarantees

[Transaction builders](../backend/src/pehle_engine/transactions.py) produce conditional operations for a standalone boto3 client. Use `client.transact_write_items(TransactItems=transact_items(table_name, plan))`. Each plan checks READY and touches each item once. [DynamoDB transactions](https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_TransactWriteItems.html) commit or reject the entire set.

| Operation | Conditions and writes | Retry behaviour for the API |
| --- | --- | --- |
| Create alert | Reserve ONCE, put ALERT and append audit. Use [attribute_not_exists(pk)](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Expressions.ConditionExpressions.html) on each exact key. | Read ONCE to recover the existing alert. A condition on a non-key attribute at a different alert ID cannot enforce uniqueness. |
| Confirm | Check farmer ownership and PENDING, REMINDED or FLAGGED. Update alert, put CONFIRM and append audit together. | Strongly read CONFIRM. Return its original timestamp only to the matching owner. |
| Claim | Match available state and persisted bundle attributes. Require sufficient matching stock. Mark claimed, decrement stock, put CLAIM and append audit. | Strongly read CLAIM. Same volunteer gets the original result. Another gets 409 with an available alternative or null. Never auto-claim the alternative. |
| Reminder and flag, Task 22 | Require the previous open state. Record each transition and audit event conditionally. Recheck before dispatch. | Stop on confirmation. Use a separate delivery key per alert and step. |
| Reassignment and delivery, Task 27 | Check current status and assignee. Change destination or status and append an audit delta. | Preserve the original claim and never deduct reserved stock again. |

A cancellation alone does not identify a duplicate. If no matching record exists, distinguish a closed run, changed stock, wrong actor and transient transaction conflicts. Retry transient errors with bounded backoff. Only the later API layer sends notifications or translates errors to HTTP.

## Local checks

Run from `backend/`. The default suite needs Python and make. The second suite uses Moto in an isolated environment and no AWS account.

```sh
python3 -m unittest discover -s tests -v
python3 -m venv .venv
.venv/bin/python -m pip install '.[dbtest]'
.venv/bin/python -m unittest discover -s integration -v
```

The emulator tests exercise actual request shapes, duplicate rejection, read boundaries and rollback. Simultaneous live requests, IAM permissions and deployment remain separate checks.

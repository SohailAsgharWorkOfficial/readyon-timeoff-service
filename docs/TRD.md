# ReadyOn Time-Off Microservice — Technical Requirements Document (TRD)

**Project:** ReadyOn Take-Home — Time-Off Microservice  
**Stack:** NestJS • SQLite • TypeORM • Jest • Supertest  
**Status:** Design-first TRD; this repository also contains a working implementation.

> Implementation note (April 25, 2026): The code in this repo implements a focused subset of this TRD for the take-home scope. For the authoritative list of implemented endpoints and how to run the service, see `README.md`.

This document is written as if this service were heading to production: it calls out invariants, failure modes, and tradeoffs explicitly. Where the external HCM contract is unknown, the design introduces clear abstractions and conservative defaults.

---

## Table of Contents
- [1) Problem Statement](#1-problem-statement)
- [2) Goals](#2-goals)
- [3) Non-Goals (for take-home scope)](#3-non-goals-for-take-home-scope)
- [4) Assumptions & Domain Definitions](#4-assumptions--domain-definitions)
- [5) High-Level Architecture](#5-high-level-architecture)
- [6) Data Model (Conceptual)](#6-data-model-conceptual)
- [7) Database Schema (SQLite / TypeORM)](#7-database-schema-sqlite--typeorm)
- [8) API Design (REST)](#8-api-design-rest)
- [9) Business Rules & Validation](#9-business-rules--validation)
- [10) HCM Sync Strategy](#10-hcm-sync-strategy)
- [11) Error Handling & Resilience](#11-error-handling--resilience)
- [12) Observability](#12-observability)
- [13) Testing Strategy (Jest + Supertest)](#13-testing-strategy-jest--supertest)
- [14) Edge Cases Checklist](#14-edge-cases-checklist)
- [15) Project Plan (Implementation Roadmap)](#15-project-plan-implementation-roadmap)
- [16) Alternatives Considered](#16-alternatives-considered)

## 1) Problem Statement
ReadyOn allows employees to request time off. An external HCM system (e.g., Workday/SAP) is the **source of truth** for employee master data, dimensions (employee, location, leave type), and time-off balances. ReadyOn must:
- Accept and manage time-off requests.
- Validate requests defensively (insufficient balance, invalid dimensions, overlaps).
- Stay synchronized with HCM via **real-time API** and **batch API**.
- Behave safely under HCM errors and balance changes (fail closed where correctness is required).

## 2) Goals
- Provide a small, production-leaning REST API for time-off requests.
- Maintain a local cache of HCM balances and relevant dimensions.
- Ensure idempotency and safe concurrency for request creation.
- Provide clear error responses for invalid requests and stale/unknown balances.
- Offer a batch reconciliation mechanism to detect and correct drift vs HCM.

### 2.1 Success Criteria (take-home)
- `POST /v1/time-off-requests` is **idempotent** and safe under client retries.
- Concurrent creates cannot produce duplicate requests for the same idempotency key.
- Overlapping requests are rejected deterministically.
- If balance is unknown/stale and real-time HCM validation cannot be performed, the service returns a retryable error (no “best guess” approvals).
- Batch sync is safe to retry and records an audit summary for each run.

## 3) Non-Goals (for take-home scope)
- Payroll processing, accrual calculation rules, complex entitlement engines.
- Multi-region deployment, sharding, or high-scale performance tuning.
- Full authN/authZ integration with an identity provider (kept minimal).
- UI, notifications, manager approval workflows (unless explicitly required later).

## 4) Assumptions & Domain Definitions
- **Employee** belongs to exactly one **Location** for balance purposes.
- **Balances are per employee per location per leave type**.
- Time off is requested for **date ranges** (inclusive start/end) in the employee’s location time zone.
- HCM is authoritative; ReadyOn stores a **cache** with staleness metadata.
- Real-time HCM API can validate/reserve/confirm time off (conceptually); batch API provides periodic snapshots.

> Note: Exact HCM contract is not provided; this TRD defines an internal abstraction (`HcmClient`) with mockable endpoints.

## 5) High-Level Architecture
**Modules**
- **TimeOffRequests API**: CRUD-ish endpoints, validation, idempotency, state transitions.
- **HCM Sync**: real-time validation calls + scheduled batch imports + reconciliation logging.
- **Persistence**: SQLite + TypeORM entities/migrations.
- **Observability**: structured logs, request correlation IDs, basic metrics-ready events.

**Key design choices**
- **Fail closed on uncertain balance**: if balance is missing/stale and real-time HCM validation fails/unavailable, do not accept a request as valid; return a retryable error.
- **Idempotent create**: `Idempotency-Key` prevents duplicate requests on client retries.
- **Concurrency is explicit**: write paths use transactions and conflict-safe persistence patterns; balance “double spend” is prevented by HCM real-time confirmation (ReadyOn does not attempt to be the source of truth for balances).

### 5.1 Trust Boundaries & Consistency Model
- **Source of truth**: HCM (employees, locations, leave types, balances).
- **ReadyOn guarantees**:
  - Durable storage of submitted requests once accepted.
  - Deterministic validation rules for overlap and dimensions (given current cached/HCM data).
  - Idempotent behavior for client retries.
- **ReadyOn does not guarantee**:
  - Balances remain unchanged after submission (HCM may adjust balances).
  - An eventually consistent cache is always fresh; staleness is explicitly surfaced via behavior.

### 5.2 Concurrency Model (high level)
- SQLite has a single-writer model; we still treat concurrency as real because the API can be called concurrently.
- All request creation logic runs in a single DB transaction, and idempotency handling prevents duplicate side effects.
- Where correctness depends on external consistency (balances), we rely on HCM real-time validation rather than attempting local “reserve” semantics.

## 6) Data Model (Conceptual)
Core entities:
- `Employee` (from HCM)
- `Location` (from HCM)
- `LeaveType` (from HCM; e.g., Vacation, Sick)
- `Balance` (cache of HCM balance; per employee+location+leave type)
- `TimeOffRequest` (submitted by employee)
- `IdempotencyKey` (dedupe layer for create endpoints)
- `HcmSyncRun` (audit of batch sync and reconciliation)

### TimeOffRequest State Machine (minimal)
- `DRAFT` (optional; likely omitted in take-home)
- `SUBMITTED` (created and recorded)
- `REJECTED` (invalid or insufficient balance)
- `CANCELLED` (cancelled by employee)

Optional (if modeling HCM confirmation explicitly):
- `PENDING_HCM` (submitted locally, awaiting real-time confirmation)
- `CONFIRMED` (confirmed by HCM)
- `FAILED_HCM` (real-time call failed; request not confirmed)

For take-home simplicity, the recommended approach is:
- Create → validate locally + attempt real-time HCM validation → return `SUBMITTED` on success, otherwise reject/503 depending on failure class.

---

## 7) Database Schema (SQLite / TypeORM)
All tables use `id` as `uuid` strings unless otherwise noted. Timestamps are ISO strings or sqlite datetime-compatible strings.

### 7.0 Data Integrity Principles
- Prefer **database-enforced uniqueness** for idempotency keys and cached dimensions.
- Treat “overlap prevention” as a **write-path invariant** (enforced via transactional checks, and optionally via additional schema if the service graduates from take-home to production DBs with richer constraint support).
- Keep HCM snapshots **auditable** via `as_of` and `hcm_sync_runs`.

### 7.1 `employees`
| column | type | notes |
|---|---|---|
| id | uuid (PK) | internal id |
| external_employee_id | text (unique) | HCM employee identifier |
| location_id | uuid (FK) | current location (cached) |
| status | text | `ACTIVE` / `INACTIVE` |
| created_at | datetime | |
| updated_at | datetime | |

Indexes:
- unique(`external_employee_id`)
- index(`location_id`)

### 7.2 `locations`
| column | type | notes |
|---|---|---|
| id | uuid (PK) | |
| external_location_id | text (unique) | HCM location identifier |
| name | text | |
| timezone | text | IANA TZ (e.g., `America/Chicago`) |
| created_at | datetime | |
| updated_at | datetime | |

### 7.3 `leave_types`
| column | type | notes |
|---|---|---|
| id | uuid (PK) | |
| external_leave_type_id | text (unique) | HCM leave type identifier |
| code | text | e.g., `VACATION` |
| name | text | |
| unit | text | `DAYS` (default for take-home) |
| created_at | datetime | |
| updated_at | datetime | |

### 7.4 `balances`
| column | type | notes |
|---|---|---|
| id | uuid (PK) | |
| employee_id | uuid (FK) | |
| location_id | uuid (FK) | denormalized for quick lookups |
| leave_type_id | uuid (FK) | |
| available_amount | real | cached available balance |
| as_of | datetime | timestamp from HCM snapshot |
| stale_after | datetime | derived; marks when cache should be treated as stale |
| version | integer | optimistic lock counter |
| created_at | datetime | |
| updated_at | datetime | |

Constraints / Indexes:
- unique(`employee_id`, `location_id`, `leave_type_id`)
- index(`employee_id`)
- index(`as_of`)

### 7.5 `time_off_requests`
| column | type | notes |
|---|---|---|
| id | uuid (PK) | |
| employee_id | uuid (FK) | |
| location_id | uuid (FK) | captured at request time |
| leave_type_id | uuid (FK) | |
| start_date | text | `YYYY-MM-DD` (location tz) |
| end_date | text | `YYYY-MM-DD` (location tz) |
| amount | real | requested units (days) |
| status | text | `SUBMITTED` / `REJECTED` / `CANCELLED` |
| rejection_reason | text | nullable |
| hcm_reference | text | nullable; id returned by HCM if applicable |
| created_at | datetime | |
| updated_at | datetime | |

Indexes:
- index(`employee_id`, `start_date`, `end_date`)
- index(`status`)

### 7.6 `idempotency_keys`
| column | type | notes |
|---|---|---|
| key | text (PK) | from `Idempotency-Key` header |
| request_hash | text | hash of canonical request body + employee |
| response_code | integer | HTTP status code returned |
| response_body | text | JSON serialized response |
| status | text | `IN_PROGRESS` / `COMPLETED` |
| created_at | datetime | |
| expires_at | datetime | TTL-based cleanup |

### 7.7 `hcm_sync_runs`
| column | type | notes |
|---|---|---|
| id | uuid (PK) | |
| type | text | `BATCH_IMPORT` / `RECONCILIATION` |
| started_at | datetime | |
| finished_at | datetime | nullable |
| status | text | `SUCCESS` / `FAILED` |
| summary_json | text | counts, cursors, error summary |

---

## 8) API Design (REST)
Base path: `/v1`

### 8.1 Conventions
- All responses are JSON.
- All errors follow a consistent envelope:
```json
{ "error": { "code": "STRING", "message": "Human readable", "details": { } } }
```
- Request correlation:
  - `X-Request-Id` (optional): echoed back; otherwise generated server-side.
- Idempotency:
  - `Idempotency-Key` required for `POST /time-off-requests`.

**Authentication (take-home)**
- Minimal: `X-API-Key` (shared secret) OR stubbed auth guard.
- Authorization rules: employee can only act on own requests unless an admin key is used.

### 8.2 Idempotency Contract (must-have)
**Why:** request creation is the critical side-effecting endpoint and must be safe under retries and network ambiguity.

Rules:
- `Idempotency-Key` is scoped by `(actor, endpoint)`. Practically: store `key` plus `request_hash` computed from:
  - authenticated actor (or `employeeId` if auth is stubbed)
  - endpoint name (create time-off request)
  - canonical JSON body (stable ordering)
- Enforce basic hygiene:
  - max header length (e.g., 128 chars) and allowed charset
  - reject empty keys
  - use a stable hash (e.g., SHA-256) for `request_hash`
- First request inserts `idempotency_keys(key, request_hash, status=IN_PROGRESS)`.
  - If insert fails due to conflict:
    - If stored `request_hash` differs → 409 `IDEMPOTENCY_KEY_REUSE`.
    - If `status=COMPLETED` → replay the stored `(response_code, response_body)`.
    - If `status=IN_PROGRESS` → return 409 `IDEMPOTENCY_IN_PROGRESS` with `Retry-After` (or block briefly and re-check; take-home choice can be simple and explicit).
- Only store/replay responses that are safe and deterministic:
  - Store/replay: 201, 400, 404, 409, 422.
  - Do **not** store/replay transient upstream failures (e.g., 503); those should be retried and can succeed later.
- Lifecycle:
  - `IN_PROGRESS` rows must expire quickly (e.g., 2–5 minutes) to avoid deadlocks after crashes.
  - `COMPLETED` rows can live longer (e.g., 24 hours) to cover typical client retry windows.
  - Cleanup can be a simple scheduled deletion of expired rows.

### 8.3 Endpoints

#### Create time-off request
`POST /v1/time-off-requests`

Headers:
- `Idempotency-Key: <uuid-or-random-string>` (required)

Body:
```json
{
  "employeeId": "ext-employee-123",
  "leaveTypeId": "ext-leave-type-VAC",
  "startDate": "2026-05-01",
  "endDate": "2026-05-03"
}
```

Success (201):
```json
{
  "id": "uuid",
  "status": "SUBMITTED",
  "employeeId": "ext-employee-123",
  "leaveTypeId": "ext-leave-type-REV",
  "startDate": "2026-05-01",
  "endDate": "2026-05-03",
  "amount": 3
}
```

Failure classes:
- 400 `INVALID_INPUT` (date format, end < start, unknown leave type dimension, etc.)
- 409 `OVERLAPPING_REQUEST` (overlap with existing non-cancelled request)
- 409 `IDEMPOTENCY_KEY_REUSE` (same key, different payload hash)
- 422 `INSUFFICIENT_BALANCE` (validated via cache + real-time HCM)
- 503 `HCM_UNAVAILABLE` (cannot safely validate due to HCM error and stale/missing cache)

#### Get request
`GET /v1/time-off-requests/:id`

Success (200): returns request with status and metadata.

#### List requests (employee-scoped)
`GET /v1/employees/:employeeId/time-off-requests?from=YYYY-MM-DD&to=YYYY-MM-DD&status=SUBMITTED`

Notes:
- `employeeId` is the external employee id (HCM dimension).

#### Cancel request
`POST /v1/time-off-requests/:id/cancel`

Rules:
- Only `SUBMITTED` requests can be cancelled (take-home simplification).
- Cancellation may optionally call HCM to release reserved balance (if modeled).

#### Get balances (cached)
`GET /v1/employees/:employeeId/balances`

Response (200):
```json
{
  "employeeId": "ext-employee-123",
  "asOf": "2026-04-25T12:00:00Z",
  "balances": [
    {
      "leaveTypeId": "ext-leave-type-VAC",
      "availableAmount": 10.5,
      "stale": false
    }
  ]
}
```

#### Admin: trigger batch sync (optional for take-home)
`POST /v1/admin/hcm/sync`

Response: 202 accepted with a `syncRunId`.

#### Health
`GET /v1/health`

Response: 200 with service info; may include last sync status.

---

## 9) Business Rules & Validation
### 9.1 Date validation
- `startDate` and `endDate` must be valid `YYYY-MM-DD`.
- `endDate` must be `>= startDate`.
- (If weekends/holidays are in scope later) compute working days; otherwise treat all days equally.

### 9.2 Defensive input limits (must-have)
- Enforce max request span (e.g., `<= 365` days) to prevent pathological queries and accidental large requests.
- Enforce reasonable payload size and string length limits on IDs to avoid abuse in a take-home environment.
- Reject ambiguous/invalid dimension identifiers; never “guess” a leave type.

### 9.3 Dimension validation
- Employee must exist (from cache); if missing, attempt real-time HCM fetch; if still missing → 404 `EMPLOYEE_NOT_FOUND`.
- Leave type must exist (from cache); otherwise attempt real-time HCM fetch; if still missing → 404 `LEAVE_TYPE_NOT_FOUND`.
- Location must be valid for the employee; if mismatched, reject with 409 `LOCATION_MISMATCH` or refresh dimensions from HCM.

### 9.4 Overlap rules
- New requests cannot overlap with existing requests where `status != CANCELLED`.
- Overlap includes same start/end date intersections.

### 9.5 Balance rules
- Required amount = number of days in range (inclusive), unless partial-day is introduced later.
- If cached balance is **fresh**, validate locally, then call real-time HCM to confirm if required by spec.
- If cached balance is **stale or missing**, attempt real-time HCM lookup/validation:
  - If real-time succeeds → proceed.
  - If real-time fails → return 503 `HCM_UNAVAILABLE` (defensive fail closed).

### 9.6 Idempotency rules
- Same `Idempotency-Key` + same canonical request → return stored response.
- Same `Idempotency-Key` + different canonical request → 409 `IDEMPOTENCY_KEY_REUSE`.
- Recommended TTL: 24 hours.

### 9.7 Concurrency handling on create (must-have)
Core invariant: **a create request either (a) returns the already-created request via idempotency replay, or (b) creates exactly one new request, or (c) fails without creating one**.

Recommended transaction outline (conceptual):
1. Insert `idempotency_keys` with `IN_PROGRESS` (unique key).
2. Validate dimensions (cache-first; HCM real-time fallback).
3. Check overlap for `(employee, date range)` against existing non-cancelled requests.
4. Call HCM real-time validate/confirm (when required by staleness rules).
5. Insert `time_off_requests`.
6. Mark idempotency row `COMPLETED` and store response for replay.

Notes:
- Steps 1, 3, 5, 6 must be in the same DB transaction.
- If HCM call is performed inside the transaction, keep timeouts tight to avoid long-held locks; alternatives are discussed in [16) Alternatives Considered](#16-alternatives-considered).
- On non-deterministic failures (timeouts, 5xx, 503), ensure the `IN_PROGRESS` idempotency row is either deleted/expired or left to expire quickly so the client can retry.

---

## 10) HCM Sync Strategy
### 10.1 Real-time API usage (request-time)
Use real-time API to:
- Resolve missing dimensions (employee, leave type, location).
- Validate available balance at the moment of request submission.
- Optionally create/reserve a request in HCM (modeled via `hcm_reference`).

### 10.2 Batch API usage (scheduled)
Batch sync periodically pulls:
- Employee dimension updates (status/location changes)
- Leave types
- Balances snapshot

Implementation plan:
- Scheduled job (e.g., every N minutes) triggers `BATCH_IMPORT` run.
- Each run records counts, errors, and `as_of` timestamps in `hcm_sync_runs`.

### 10.3 Reconciliation & drift handling
Drift scenarios:
- HCM balance decreased due to external consumption
- HCM corrected balances retroactively
- Employee moved locations (dimension change)

Approach:
- Batch sync overwrites/updates `balances` and updates `as_of`.
- Requests are not retroactively rejected automatically in take-home scope; instead:
  - New requests use latest known data.
  - If future scope includes approval workflows, reconciliation can flag requests for review.

### 10.4 Defensive sync behavior (must-have)
- Batch import is **idempotent**: repeated runs with the same snapshot should result in the same database state.
- Handle partial failure explicitly:
  - A sync run is either `SUCCESS` or `FAILED`, with a summary (counts + error details).
  - If the batch API supports pagination/cursors, persist cursor progress in `summary_json` so reruns can resume or restart deterministically.
- Do not delete dimensions on missing records unless the HCM contract guarantees full snapshots; prefer marking inactive (`status=INACTIVE`) to avoid accidental data loss.

---

## 11) Error Handling & Resilience
### 11.1 Failure mode classification (HCM)
We treat upstream failures as first-class product behavior, not “exceptions”.

| HCM condition | Example | ReadyOn behavior |
|---|---|---|
| Invalid dimension | 404 employee/leave type not found | surface as 404 (`EMPLOYEE_NOT_FOUND` / `LEAVE_TYPE_NOT_FOUND`) |
| Business rule failure | HCM says insufficient | surface as 422 `INSUFFICIENT_BALANCE` |
| Rate limit | 429 | treat as transient; return 503 `HCM_RATE_LIMITED` with `Retry-After` when available |
| Timeout / 5xx | 504/500 | treat as transient; if correctness depends on it → 503 `HCM_UNAVAILABLE` |
| Conflicting data | batch says balance X, real-time says Y | prefer real-time for request-time decisions; record drift via reconciliation |

### 11.2 Retry & timeouts
- Real-time calls: bounded retries (e.g., 1 retry) with jitter; strict timeouts.
- Batch calls: retries are allowed because they are out of band; ensure idempotent upserts.

### 11.3 Fail-closed rules (defensive correctness)
- If the balance needed for validation is missing/stale and real-time HCM cannot be reached, return 503 rather than accepting a request that might overdraft.
- If dimensions are missing and cannot be fetched reliably, return 404/503 depending on the failure class; do not create “unknown” placeholder rows.

---

## 12) Observability
- Structured logs with fields: `requestId`, `employeeId`, `timeOffRequestId`, `hcmCorrelationId`.
- Audit logging (optional): store key events (request created/cancelled, sync run summary).
- Metrics-ready counters (implementation later):
  - `hcm.realtime.success/fail`
  - `sync.batch.success/fail`
  - `requests.created/rejected`

### 12.1 Auditing & PII hygiene
- Avoid logging sensitive HR details. Identifiers should be safe to log (opaque external IDs are acceptable).
- Log only what is required to debug: correlation IDs, request IDs, and high-level error codes.

---

## 13) Testing Strategy (Jest + Supertest)
### 13.1 Test levels
- **Unit tests**
  - Pure validation: date parsing, overlap detection, amount calculation, idempotency key rules.
  - HCM client adapter behavior: mapping external errors to internal error codes.
- **Integration tests (DB)**
  - Repository-level: unique constraints, idempotency persistence, optimistic locking behavior.
  - Use SQLite test database per suite; run migrations for realism.
- **E2E API tests (Supertest)**
  - `POST /time-off-requests` happy path (fresh balance).
  - Stale/missing balance requiring real-time HCM.
  - Insufficient balance → 422.
  - Overlap detection → 409.
  - Idempotent retry returns same response.
  - Idempotency key reuse with different payload → 409.
  - Cancel request flow.

### 13.2 Mocking HCM
- Provide an in-process fake `HcmClient` implementation in tests:
  - deterministic responses
  - error injection (timeouts, 500s, 404 dimension not found)
- Ensure tests cover “fail closed” behavior on HCM unavailability.

### 13.3 Data fixtures
- Seed employees/locations/leave types/balances with helper builders.
- Include cases for location/timezone differences (validation uses local date only in take-home).

---

## 14) Edge Cases Checklist
### Input & validation
- `endDate < startDate`
- invalid date strings (e.g., `2026-02-30`)
- extremely large ranges (e.g., years) → enforce max range (e.g., 365 days)
- unknown employee / leave type
- employee inactive
 - employee location changed in HCM between request submission and sync

### Balance & sync
- stale cache but real-time HCM succeeds
- stale cache and real-time HCM fails → 503
- balance changes between create attempts (race)
- batch sync overwrites balances while requests are being created
 - batch sync missing records (ensure we mark inactive, not delete)

### Requests
- overlapping ranges with existing submitted request
- duplicate create due to client retry (idempotency)
- idempotency key reuse with different payload
- cancellation of already cancelled/non-existent request
 - concurrent duplicate creates with same idempotency key (in-progress behavior)

### Operational
- HCM rate limiting (429) treated as transient
- partial batch sync failure and rerun safety
- database unique constraint violations surfaced as 409 where appropriate

---

## 15) Project Plan (Implementation Roadmap)
> This section is a “complete plan” for building the microservice after documentation approval.

### Milestone 0 — Repo & Tooling
- Initialize NestJS app structure
- Add TypeORM + SQLite config (dev/test)
- Add lint/format scripts (minimal)
- Add Jest + Supertest harness, test DB lifecycle helpers

### Milestone 1 — Persistence Layer
- Define entities + migrations:
  - employees, locations, leave_types, balances, time_off_requests, idempotency_keys, hcm_sync_runs
- Add repositories/services for basic CRUD and query patterns (overlap checks, latest balances)

### Milestone 2 — HCM Client Abstraction
- Define `HcmClient` interface:
  - getEmployee, listLeaveTypes, getBalances, validateTimeOffRequest (or equivalent)
- Implement a stubbed adapter (config-driven) and a fake for tests
- Implement error mapping + retry policy (bounded)

### Milestone 3 — API Endpoints
- `POST /time-off-requests` with:
  - validation
  - idempotency
  - overlap detection
  - balance checks (cache + real-time)
- `GET /time-off-requests/:id`, list endpoint, cancel endpoint
- `GET /employees/:employeeId/balances`
- `GET /health`

### Milestone 4 — Sync Jobs
- Batch sync endpoint (admin) and scheduled job
- Persist `hcm_sync_runs` and update cached dimensions/balances
- Add reconciliation logging (counts + diffs)

### Milestone 5 — Testing & Hardening
- Unit + integration + e2e coverage for all “failure classes”
- Add request correlation and structured logging
- Validate concurrency behavior (idempotency + optimistic lock)

### Milestone 6 — Documentation & Packaging
- OpenAPI spec (generated/handwritten)
- README with run instructions (dev/test)
- Seed scripts for local demo data

---

## 16) Alternatives Considered
### 16.1 Overlap prevention strategies
1) **Application-level overlap query inside a transaction (recommended for take-home + SQLite)**
   - Pros: simple, minimal schema changes.
   - Cons: relies on correct transaction boundaries; in DBs with weaker isolation, may need stronger constraints.
2) **Per-day occupancy table (stronger invariant)**
   - Approach: store one row per `(employee, date)` for each active request; enforce uniqueness on `(employee_id, date)`.
   - Pros: overlap is enforced by the database.
   - Cons: more rows; cancellation requires cleanup; more complex.
3) **DB exclusion constraints**
   - Great in PostgreSQL; not available in SQLite.

### 16.2 Where to place the HCM real-time call relative to the DB transaction
1) **Inside the DB transaction**
   - Pros: simplest to reason about atomicity.
   - Cons: holds DB locks while waiting on network; can reduce throughput.
2) **Outside the DB transaction with an “in-progress” idempotency row (recommended)**
   - Insert idempotency as `IN_PROGRESS`, commit, call HCM, then open a new transaction to finalize request + idempotency `COMPLETED`.
   - Pros: avoids holding locks across network; still prevents duplicate side effects.
   - Cons: needs careful handling of crashes/timeouts (stuck `IN_PROGRESS` rows should expire).

### 16.3 Fail-open vs fail-closed on stale/missing balances
- **Fail-open** would increase availability but risks accepting invalid requests (overdraft) and is not acceptable for HR time-off correctness.
- **Fail-closed** is chosen: correctness over availability for request acceptance.

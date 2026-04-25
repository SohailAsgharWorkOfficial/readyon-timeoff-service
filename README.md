# ReadyOn Time-Off Service

NestJS microservice for creating and managing time-off requests with a local SQLite cache of balances and an in-process **Mock HCM** (Human Capital Management) system used to validate balances and simulate external failures.

## Project overview

This service exposes a small REST API to:
- Verify an employee’s balance (`GET /v1/balances/:employeeId/:locationId`) using local cache plus an optional real-time check against Mock HCM.
- Create idempotent *pending* time-off requests (`POST /v1/time-off/requests`) that **reserve** days locally.
- Approve/reject/cancel requests (`POST /v1/time-off/requests/:id/{approve|reject|cancel}`).
- Sync balances from HCM-style sources via an admin trigger and a batch endpoint.

Note on terminology: `reservedDays` in the **local** balance represents *pending holds*, while `reservedDays` returned from **Mock HCM** represents what the mock considers *filed/held externally* (it is intentionally a simplified simulation).

The API uses a consistent error envelope:

```json
{ "error": { "code": "…", "message": "…", "details": { } } }
```

## Architecture summary

- **Framework:** NestJS (`src/main.ts`) with a global `/v1` prefix and validation pipe.
- **Persistence:** SQLite + TypeORM.
  - `BalanceEntity` tracks `availableDays`, `reservedDays`, and `lastSyncedAt`.
  - `TimeOffRequestEntity` tracks `requestedDays`, `status`, `idempotencyKey`, and HCM references.
- **Modules (high level):**
  - `balances/`: read-only balance view combining local cache + real-time HCM verification.
  - `requests/`: request lifecycle + idempotency + reservation semantics.
  - `sync/`: admin sync (pull) + batch balance updates (push).
  - `mock-hcm/`: in-process HCM emulator + failure injection.
- **Concurrency strategy (SQLite-friendly):**
  - Write operations are serialized via `WriteLockService` to avoid SQLite “database is locked” behavior under concurrent writers.
  - Some write paths additionally retry transient `SQLITE_BUSY` failures.

## Setup instructions

### Prerequisites
- Node.js 18+ (20 recommended)
- npm

### Install
```bash
npm ci
```

### Environment variables
- `PORT` (default: `3000`)
- `DB_PATH` (default: `data/readyon.sqlite`, use `:memory:` for ephemeral)
- `TYPEORM_SYNCHRONIZE` (default: `false`)  
  For local/dev you typically want `true` so tables are created automatically.
- `TYPEORM_LOGGING` (default: `false`)

## How to run locally

### Development (TypeScript, hot-ish reload via ts-node)
```bash
# macOS/Linux
export TYPEORM_SYNCHRONIZE=true
npm run start:dev

# PowerShell
$env:TYPEORM_SYNCHRONIZE="true"
npm run start:dev
```

### Production-ish (build then run)
```bash
npm run build
node dist/main.js
```

Service listens on `http://localhost:3000` by default and all routes are under `/v1`.

## How to run tests

```bash
npm test
```

E2E tests:
```bash
npm run test:e2e
```

## How to run coverage

```bash
npm run test:cov
```

Artifacts are written to `coverage/` (including an HTML report under `coverage/lcov-report/`).

## How to run lint / format

```bash
npm run lint
npm run format
```

## API examples (curl)

Base URL:
```bash
BASE_URL=http://localhost:3000/v1
```

### Health
```bash
curl -sS "$BASE_URL/health"
```

### Reset Mock HCM (recommended for repeatable local demos)
```bash
curl -sS -X POST "$BASE_URL/mock-hcm/reset"
```

### Get balance (local + optional real-time verification)
```bash
curl -sS "$BASE_URL/balances/ext-employee-123/ext-location-CHI"
```

### Seed/update local cache via batch sync
```bash
curl -sS -X POST "$BASE_URL/sync/hcm/batch-balances" \
  -H "Content-Type: application/json" \
  -d '{"balances":[{"employeeId":"ext-employee-123","locationId":"ext-location-CHI","availableDays":10}]}'
```

### Create a pending request (idempotent)
```bash
curl -sS -X POST "$BASE_URL/time-off/requests" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: idem-001" \
  -d '{"employeeId":"ext-employee-123","locationId":"ext-location-CHI","requestedDays":2}'
```

### Approve a request (files time off in Mock HCM, then finalizes locally)
```bash
REQUEST_ID="paste-request-id-here"
curl -sS -X POST "$BASE_URL/time-off/requests/$REQUEST_ID/approve"
```

### Reject / cancel a request (releases reserved days locally)
```bash
curl -sS -X POST "$BASE_URL/time-off/requests/$REQUEST_ID/reject"
curl -sS -X POST "$BASE_URL/time-off/requests/$REQUEST_ID/cancel"
```

### Trigger “pull” sync from the HCM client (admin endpoint)
```bash
curl -sS -X POST "$BASE_URL/admin/hcm/sync" \
  -H "Content-Type: application/json" \
  -d '{"employeeId":"ext-employee-123"}'
```

### Simulate HCM failures (to test resilience behavior)
Fail the next HCM call with a 503:
```bash
curl -sS -X POST "$BASE_URL/mock-hcm/balance-change" \
  -H "Content-Type: application/json" \
  -d '{
    "employeeId":"ext-employee-123",
    "locationId":"ext-location-CHI",
    "simulate":{"mode":"error","failNext":1,"errorStatus":503,"errorCode":"HCM_UNAVAILABLE"}
  }'
```

## Mock HCM (what it is and how it works)

The service includes an in-process module (`src/mock-hcm/`) that plays two roles:
1) **HTTP API** under `/v1/mock-hcm/**` for local testing and deterministic simulations.
2) **Dependency-injected HCM client** (implements `HcmClient`) used by `SyncService` and balance verification.

### Seed data
On reset, Mock HCM seeds a single employee and balance:
- `employeeId`: `ext-employee-123`
- `locationId`: `ext-location-CHI`
- `availableDays`: `10`
- `reservedDays`: `0`

### Failure simulation model
Mock HCM can simulate:
- transient unavailability/timeouts (intended to be retryable)
- deterministic error responses (intended to fail the operation)

You can configure it via `POST /v1/mock-hcm/balance-change` with a `simulate` block.

## Design tradeoffs

- **Correctness over availability on create:** if real-time HCM balance cannot be verified (HCM unavailable), request creation fails closed with a retryable error.
- **SQLite-friendly serialization:** a simple in-process write lock is used to keep write behavior deterministic and avoid lock errors.
- **Local reservations:** creating a request reserves days locally; approval converts reservation into a deduction, while reject/cancel releases the reservation.
- **Batch sync preserves reservations:** batch balance updates overwrite `availableDays` but keep `reservedDays` to avoid losing in-flight holds.

For deeper design context, see `docs/TRD.md` (original take-home design spec).

## Known limitations

- **No real HCM integration:** HCM calls are simulated in-process; replacing it with a real adapter would require wiring `HcmClient` into request flows (not just sync).
- **No migrations:** local runs rely on `TYPEORM_SYNCHRONIZE=true` to create schema; production-grade migrations are intentionally out of scope.
- **Simplified domain model:** requests only track `requestedDays` (no start/end dates, leave types, overlap checks, or accrual rules).
- **No auth/authz:** admin endpoints are not protected.
- **Operational features are minimal:** no metrics, tracing, rate limiting, or structured request logging beyond Nest’s defaults.
- **Single-process lock:** concurrency protection is in-memory; it does not coordinate across multiple service instances.

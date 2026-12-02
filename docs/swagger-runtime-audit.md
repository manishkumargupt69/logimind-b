# Swagger Versus Runtime Audit

This document captures the current first-pass audit between Swagger annotations and observed runtime behavior.

It is not a full endpoint-by-endpoint certification. It highlights the most important mismatches or drift risks found during documentation review.

## Audit Scope

Reviewed surfaces:

- global Swagger config in `docs/swagger.js`
- representative operational controllers including booking, GC, hub CN inventory, and tracking

## Global Observations

### 1. Security defaults are broad

Observed behavior:

- Swagger defines global security with `TokenAuth` and `CompanyHeader`
- some endpoints may be public or vary by route intent, but the global definition can make all routes appear secured by default

Risk:

- Swagger consumers may over-assume auth requirements or miss genuinely public flows

### 2. Server URL is environment-sensitive

Observed behavior:

- generated Swagger server URL depends on:
  - `x-forwarded-prefix`
  - `SWAGGER_BASE_PATH`
  - `API_BASE_PATH`
  - `NODE_ENV`

Risk:

- incorrect proxy or base-path setup can make documented server URLs inaccurate in deployed environments

## Booking Findings

Primary controller:

- `app/modules/operation/orderManagement/booking/booking.controller.js`

Observed drift risks:

- detail endpoint uses `POST /booking/details-booking/:id` instead of the more typical `GET`
- create and update endpoints rely on multipart fields such as `data`, `filesMeta`, and `files`; actual validation is service-backed and may be stricter than the schema comment suggests
- contract-rate behavior depends on contract approval state and fallback standard contract lookup, which is more complex than a simple lookup API description

Recommendation:

- document operational outcomes such as:
  - under-review contract
  - standard-contract fallback
  - no-rate-found cases

## GC Findings

Primary controller:

- `app/modules/operation/orderManagement/gc/gc.controller.js`

Observed drift risks:

- detail endpoint also uses `POST /gc/details-gc/:id`
- GC status language in Swagger examples tends to imply conventional lifecycle values, while runtime logic uses `Draft`, `Submit`, and `Confirmed`
- confirmation side effect is more significant than the docs suggest because it creates CN inventory

Recommendation:

- Swagger descriptions should explicitly mention that confirm creates downstream CN inventory

## Hub CN Inventory Findings

Primary controller:

- `app/modules/hub/hubCNInv/hubCNInv.controller.js`

Observed drift risks:

- search endpoint has dual behavior:
  - standard paginated search
  - direct lookup by CN number, FC number, or package number when `searchValue` is passed
- scan endpoint behavior is richer than a basic "scan successful" description:
  - header-level vs package-level scan
  - multiple scan purposes
  - branch/state validation
  - tracking and movement side effects
- damage endpoint supports inferred `damagePurpose` when omitted in consolidated flows

Recommendation:

- document request branching behavior and side effects more explicitly

## Tracking Findings

Primary controller:

- `app/modules/tracking/cnTracking/cnTracking.controller.js`

Observed mismatch:

- schema comments suggest a narrow enum such as `in-transit`, `delivered`, `delayed`, `damaged`
- runtime writers elsewhere in the system store broader event-like values such as `Draft`, `Submit`, `Confirmed`, `Scanned for Receipt`, and `Damage at Hub CN Inventory`

Risk:

- generated docs can underrepresent the true status vocabulary returned by tracking endpoints

Recommendation:

- either broaden the documented enum or remove the strict enum where runtime behavior is intentionally open-ended

## Common Drift Patterns

Patterns that deserve a repo-wide audit later:

- `POST` used for detail reads and search endpoints instead of more conventional `GET`
- multipart payloads documented at a shape level while actual rules live in validators/services
- status enums in Swagger comments being narrower than runtime event strings
- downstream side effects not always described in confirm/submit style endpoints

## High-Priority Cleanup Targets

1. Tracking status schemas should be aligned with actual runtime values.
2. Booking and GC confirm endpoint docs should mention downstream side effects.
3. Hub CN inventory search and scan docs should explain branching behavior and scan-purpose logic.

## Recommended Audit Method For Later

For a deeper pass:

1. compare each route registration file against controller Swagger blocks
2. verify auth requirements against actual middleware wiring
3. compare validator rules with documented request schemas
4. compare service side effects with documented endpoint summaries

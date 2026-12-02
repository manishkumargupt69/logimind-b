# Project Architecture Overview

## System Summary

This repository is a modular Express backend for relocation and logistics operations. The architecture combines:

- platform services such as auth, uploads, notifications, translation, and API management
- master-data modules for configurable reference data
- business transaction modules for booking, GC, hub, procurement, inventory, fleet, and tracking
- a shared infrastructure layer used by all domains
- Prisma as the primary persistence access layer

## Entry Flow

### Application bootstrap

`app.js` is the runtime entrypoint and is responsible for:

- Express app creation
- security middleware via `helmet`
- JSON and URL-encoded body parsing
- CORS and cookie parsing
- language detection and translation middleware
- request/response logging
- global rate limiting
- Prisma attachment to `req`
- timezone-aware response transformation
- static file exposure for `files/` and `reports/`
- Swagger setup
- scheduler startup

### Route registration

Routing is grouped by domain in `app/routes/` and aggregated through `app/router.js`.

- `platform.routes.js`
  - auth, public APIs, upload flows, approval, GPS, AI, notification, translation, face, logging, third-party, and integration/runtime modules
- `admin.routes.js`
  - admin master data such as user, geo, company, location, prefix, employee, role-component, and problem types
- `master.routes.js`
  - master data, configuration, operational reference data, and `standardApi` modules
- `business.routes.js`
  - business workflows and master-adjacent operational surfaces such as booking, GC, fleet, procurement, inventory, hub, tracking, support-ticket, and accounting

## Main Source Layout

```text
app/
  auth/
  jobs/
  log/
  modules/
    masterData/
    operation/
    systemUtility/
    tracking/
    upload/
    public/
    chatBot/
  routes/
  shared/
  standardApi/   # special-case runtime surface mounted from master routes
  thirdParty/
prisma/
  schema/
docs/
test/
```

Naming is not fully uniform across the repo. Some domains use mixed casing such as `inventory`, `GHU`, `Instruction`, and `orderManagement`, so local consistency is more important than forcing a new naming convention into an existing area.

## Layered Design

### Controller layer

Controllers are responsible for:

- HTTP request parsing
- request validation entry
- auth enforcement
- calling services
- Swagger doc comments

Observed pattern:

- controllers frequently use `requestHandler`
- many authenticated controllers use `authService.validate`
- CRUD-like controllers often delegate to `masterCreator`

### Service layer

Services hold:

- business rules
- orchestration logic
- nested transactional workflows
- coordination across repository, shared helper, and mapper code

Examples of service-heavy domains:

- `auth`
- `operation/orderManagement`
- `operation/hub`
- `operation/inventory`
- `operation/procurement`
- `operation/fleet`

### Repository layer

Repositories encapsulate:

- Prisma query composition
- repeated lookup logic
- transactional data operations

This pattern is used in more workflow-heavy modules, while some simpler modules still rely directly on shared CRUD helpers.

### Mapper layer

Mappers shape:

- nested Prisma create payloads
- nested Prisma update payloads
- cross-entity transformation for derived data
- domain-specific response formatting

### Validator layer

Validators enforce:

- module-local payload rules
- required field checks
- lightweight input normalization expectations

## Domain Map

### Platform and system modules

- `standardApi`
- `auth`
- `modules/public`
- `modules/upload`
- `modules/systemUtility`
- `modules/chatBot`
- `thirdParty/ai`
- `thirdParty/gps`
- `thirdParty/face`
- `log`

### Administrative modules

- `modules/masterData/admin`

### Master and configuration modules

- `modules/masterData/global`
- `modules/masterData/configuration`
- `modules/masterData/operationalData`
- `modules/masterData/inventory`
- `modules/masterData/account`
- `modules/masterData/creditControl`
- `modules/masterData/fleet`
- `modules/masterData/hub`
- `modules/masterData/supportTicket`

### Operational transaction modules

- `modules/operation/orderManagement`
- `modules/operation/fleet`
- `modules/operation/hub`
- `modules/operation/inventory`
- `modules/operation/procurement`
- `modules/operation/ewayBill`
- `modules/operation/jobs`
- `modules/operation/supportTicket`
- `modules/tracking`

## Shared Infrastructure

`app/shared/` is the backbone of the codebase.

### Key shared areas

- `auth`
  - shared auth helpers and security logic
- `config`
  - environment-driven configuration
- `errors`
  - `AppError`, common error mapping, and error shaping
- `files`
  - upload helpers, storage adapters, signed URL support
- `helpers`
  - common utility functions and shared workflow helpers
- `http`
  - request handlers, translation-aware response helpers, language middleware, rate limiting
- `integrations`
  - external system integration support
- `logging`
  - request logging, morgan, winston wiring
- `prisma`
  - Prisma client wrapper and query instrumentation
- `reporting`
  - export and reporting support

## Data Architecture

### Prisma schema organization

The Prisma schema is split across many files under `prisma/schema/`. This indicates:

- high domain breadth
- model-per-concern organization
- strong need for careful schema/service alignment

### Common data patterns observed

- transactional headers with nested detail tables
- master/configuration tables using shared CRUD helper flows
- cross-linking between booking, GC, tracking, hub, and inventory records
- translation-aware reference data
- workflow and approval-related status-driven state handling

## Request Lifecycle

Typical authenticated business flow:

1. route registration selects domain controller
2. auth middleware validates token and session
3. validator checks module payload
4. service starts transaction or workflow
5. repository and/or shared helper executes Prisma operations
6. response is passed through shared JSON transformer for timezone and message translation

## Scheduled Jobs

Jobs live under `app/jobs/` and currently include:

- API runtime scheduling code
- GPS-related job code
- notification job code

Scheduler startup is triggered automatically from `app.js` using `scheduler.startAll?.()`, but active startup is gated by `RUN_SCHEDULER === 'true'`.

Current startup wiring in `app/jobs/index.js` only starts the dynamic API scheduler. Other job files exist in the repository but are not currently started from the central job index.

Operationally, this means scheduler-enabled environments should set `RUN_SCHEDULER=true` intentionally rather than assuming all app instances will execute cron workloads.

## Architectural Strengths

- clear split between platform, master, and business route groups
- strong shared infrastructure layer
- Prisma-first data access with transactional workflows
- flexible feature-module organization
- Swagger documentation colocated with controllers

## Architectural Risks And Gaps

- architecture decisions are currently spread across code and a few small docs rather than one maintained overview
- large Prisma surface area is not mapped to business domains in documentation
- there is no current dependency map showing which modules own which workflows
- job schedules, failure handling, and operational expectations are not documented centrally
- some modules use shared CRUD helpers while others use custom repository/service stacks, but the decision boundary is only partially documented
- route-level ownership is visible in code but not documented by business capability
- test execution expectations are unclear because `package.json` points to `test/run-tests.js`, but that entrypoint may not always be present in local workspaces

## Recommended Next Documentation Additions

- status transition maps for booking, GC, hub inventory, and trip lifecycle
- a deployment/environment runbook covering critical env vars and instance roles
- a human ownership and escalation map if team-level ownership is stable
- deeper ERD or relationship notes for the highest-impact Prisma domains

Related docs:

- [business-flow-booking-gc-hub-tracking.md](./business-flow-booking-gc-hub-tracking.md)
- [scheduler-runbook.md](./scheduler-runbook.md)
- [testing-strategy.md](./testing-strategy.md)
- [module-ownership-matrix.md](./module-ownership-matrix.md)
- [shared-helper-catalog.md](./shared-helper-catalog.md)
- [prisma-model-domain-index.md](./prisma-model-domain-index.md)
- [status-transition-reference.md](./status-transition-reference.md)
- [deployment-environment-runbook.md](./deployment-environment-runbook.md)
- [swagger-runtime-audit.md](./swagger-runtime-audit.md)

# Project Instruction Guide

## Purpose

Use this file as the practical working instruction sheet for day-to-day backend changes in this repository.

It complements:

- [AGENTS.md](../AGENTS.md)
- [project-architecture.md](./project-architecture.md)

## What This Project Is

- Node.js + Express backend
- Prisma-backed data access layer
- Feature-oriented module structure under `app/modules/`, grouped for readability into master data, operations, platform utilities, tracking, uploads, public APIs, and chatbot modules
- Swagger-driven API documentation exposed through `/api-docs`
- Scheduled jobs under `app/jobs`
- Shared platform capabilities under `app/shared`

## Core Working Rules

- Keep feature logic inside the owning module under `app/modules/<domain>/`.
- Keep controllers thin and push business rules into services.
- Use repositories for repeated or non-trivial Prisma queries.
- Use mappers for nested create/update payload shaping.
- Keep payload validation close to the module with `*.validator.js`.
- Reuse `app/shared/` helpers before creating new abstractions.
- Preserve existing route paths and response shapes unless the task explicitly requires a change.
- Prefer additive changes over broad rewrites.
- Do not create extra alias endpoints, duplicate routes, or unrequested fallbacks. Stick strictly to the single canonical API endpoint matching repo conventions, and throw explicit errors if required quick codes or master values are missing instead of falling back.

## Code Placement

### Add new business logic here

- `app/modules/masterData/`
  - `admin/` for users, employees, company, geo, documents, event/sub-event, and admin reference masters
  - `global/` for common global masters such as client, role, department, quick codes, and UOM
  - `configuration/` for configurable platform/master setup such as workflow, forms, tables, statuses, audit, and inspection forms
  - `operationalData/` for operation masters such as route, network, activity, material, process, schedule, job, GHU, and location geography
  - `account/`, `creditControl/`, `fleet/`, `Inventory/`, `hub/`, and `supportTicket/` for their respective master/reference data
- `app/modules/operation/`
  - transaction/workflow modules such as booking, GC, eWayBill, procurement, inventory, hub operations, support tickets, fleet operations, and booking jobs
- `app/modules/systemUtility/`
- `app/modules/tracking/`
- `app/modules/upload/`
- `app/modules/public/`
- `app/modules/chatBot/`

Additional runtime-adjacent areas may live outside `app/modules/` when they are clearly platform/integration specific, such as `app/auth/`, `app/log/`, and `app/thirdParty/`.

### Add reusable cross-cutting code here

- `app/shared/auth/`
- `app/shared/config/`
- `app/shared/errors/`
- `app/shared/files/`
- `app/shared/helpers/`
- `app/shared/http/`
- `app/shared/integrations/`
- `app/shared/logging/`
- `app/shared/prisma/`
- `app/shared/reporting/`

### Register routes here

- `app/routes/platform.routes.js`
- `app/routes/admin.routes.js`
- `app/routes/master.routes.js`
- `app/routes/business.routes.js`
- `app/standardApi/` is a special case already wired through `master.routes.js`; prefer extending it only when the work is truly part of the standard API surface.

Keep `app/router.js` as a small aggregator only.

## Existing Conventions To Follow

### Module file suffixes

- `*.controller.js`
- `*.service.js`
- `*.repository.js`
- `*.mapper.js`
- `*.validator.js`
- `*.job.js`

### Naming awareness

- Follow the casing already used by the owning area, even when the repo is not perfectly uniform.
- Existing examples include `masterData/inventory`, `masterData/operationalData/GHU`, `Instruction`, and mixed business names such as `orderManagement`.
- Prefer consistency with nearby folders and files over introducing a new naming style in the same area.

### API and controller style

- Most route files export an Express router.
- Auth-protected controllers commonly apply `router.all('*', authService.validate)`.
- Shared CRUD-style modules often use `app/shared/helpers/masterCreator.js`.
- Request/response formatting is standardized through `requestHandler`, `ok`, and shared HTTP utilities.

### When to use `masterCreator`

- Use `masterCreator` when the module is a standard master-data CRUD flow with predictable list/get/create/update/delete behavior.
- Prefer a custom controller/service/repository flow when the module has domain-specific validation, nested writes, workflow transitions, approval logic, side effects, or cross-entity transactions.
- When unsure, check a nearby module in the same domain before creating a new pattern.
- For Fleet Trip and On Road Maintenance (ORM), keep search/detail endpoints on `masterCreator` (`fetchAllData`/`fetchById`) and avoid custom service search/detail unless explicitly requested.

### `masterCreator` route naming convention

- Search (list) endpoint: `POST /search-<entity-name>` — uses `fetchAllData`
- Detail (single) endpoint: `POST /details-<entity-name>/:id` — uses `fetchById`
- Always use `POST` for both, not `GET`.
- Always scope by `clientId` and `companyId` from auth/headers for non-Super-Admin users.
- Set default `sortBy` and `sortOrder` in the controller before delegating to `fetchAllData`.
- Pass `include` via `req.body.include` when relations need to be eager-loaded.
- Do **not** build separate service/repository methods for simple list/detail flows that `masterCreator` can handle.

### Swagger security grouping

- All three security headers (`TokenAuth`, `CompanyHeader`, `RoleHeader`) must be grouped under a single `-` entry so Swagger UI renders all three inputs:
  ```yaml
  security:
    - TokenAuth: []
      CompanyHeader: []
      RoleHeader: []
  ```
- Do **not** put them as separate `-` list items (that would mean OR, not AND).

### Data and Prisma

- Prisma schema source is split across `prisma/schema/`.
- Typical schema workflow:
  - update files under `prisma/schema/`
  - run `npm run prisma:merge`
  - run `npm run prisma:generate`
- Update service/repository logic together when schema behavior changes.
- Be careful with nested Prisma create/update payloads; many modules rely on mapper-style shaping in services.

## Runtime Architecture Awareness

- `app.js` wires middleware, rate limits, i18n, Prisma attachment, Swagger, static files, and scheduler startup.
- `app/jobs/index.js` is invoked at app boot, but scheduled jobs only start when `RUN_SCHEDULER=true`.
- `res.json` is wrapped to apply timezone conversion and message translation before sending responses.

## High-Risk Areas

Treat these areas as production-sensitive:

- `app/auth/`
- `app/modules/public/`
- `app/modules/upload/`
- `app/modules/systemUtility/approval/`
- `app/modules/systemUtility/clientApiAssignment/`
- `app/modules/systemUtility/clientApiConfig/`
- `app/modules/systemUtility/clientApiSchedule/`
- `app/modules/operation/orderManagement/`
- `app/modules/operation/hub/`
- `app/modules/operation/procurement/`
- `app/modules/operation/inventory/`
- `app/modules/operation/supportTicket/`
- `app/shared/files/`
- `app/shared/http/`
- `app/shared/prisma/`
- `app/jobs/`

## Before You Create Something New

- Check whether the module already exists under `app/modules/`.
- Check whether the helper already exists under `app/shared/`.
- Check whether the endpoint can use `masterCreator` instead of a custom CRUD stack.
- Check whether similar nested payload handling already exists in a mapper or common service.

## Validation Expectations

- Keep module payload validation in validators.
- Optional string fields should tolerate absence cleanly.
- Do not silently change required business rules without updating the owning validator and service together.
- For nested create/update payloads, validate shape before Prisma execution where possible.

## Testing And Verification

- Start app with `npm start`
- `npm test` is configured in `package.json` to run `test/run-tests.js`; verify that the local `test/` entrypoint exists before relying on it.
- If a change affects Prisma schema, regenerate client artifacts before relying on runtime behavior.
- If tests are not feasible, document what was verified manually.

## Documentation Expectations

- Update `README.md` if top-level structure changes.
- Update this file if repository working conventions change.
- Keep Swagger comments in controllers aligned with actual request and response behavior.
- Prefer focused docs over large generic docs.

## Current Documentation Gaps

- Job runtime behavior is only partially documented; `RUN_SCHEDULER` usage, active jobs, and operational ownership should be captured more explicitly.
- Shared helper responsibilities are discoverable from folders, but not described in one place.
- Prisma domain boundaries are large and not mapped to business domains in docs.
- Test expectations need either a real maintained `test/` entrypoint or updated documentation if manual verification is the norm.

# Relocation Backend

Backend service for the relocation project.

## Current Structure

```text
relocation-b/
  app/            # application source
    routes/       # route registration split by domain
    modules/      # new feature-first modules
    shared/       # shared infrastructure and cross-module utilities
    jobs/         # scheduled jobs

  bin/            # app startup scripts
  docs/           # project and structure docs
  prisma/         # Prisma schema and database tooling
  test/           # optional test entrypoints and checks when present
  files/          # generated/report file storage
  uploads/        # uploaded file storage
  logs/           # runtime logs
```

## Project Status

- `app/shared/` is the source of truth for shared HTTP, logging, auth, errors, files, and Prisma access
- `app/shared/` now also contains shared config, helpers, integrations, and reporting utilities
- `app/modules/` is the preferred home for new business modules
- `app/routes/` now keeps route registration split by domain instead of one large router file
- `app/jobs/` is the current home for cron/scheduled jobs
- old shared `utils/` wrappers have been removed
- top-level legacy business folders have been removed from `app/`

## Run

```bash
npm start
```

## Test

```bash
npm test
```

Note: `npm test` is configured to run `test/run-tests.js`. If that entrypoint is missing in your local checkout, use targeted manual verification and document what you validated.

## Important Docs

- [docs/project-instructions.md](docs/project-instructions.md)
- [docs/project-architecture.md](docs/project-architecture.md)
- [docs/business-flow-booking-gc-hub-tracking.md](docs/business-flow-booking-gc-hub-tracking.md)
- [docs/scheduler-runbook.md](docs/scheduler-runbook.md)
- [docs/testing-strategy.md](docs/testing-strategy.md)
- [docs/module-ownership-matrix.md](docs/module-ownership-matrix.md)
- [docs/shared-helper-catalog.md](docs/shared-helper-catalog.md)
- [docs/prisma-model-domain-index.md](docs/prisma-model-domain-index.md)
- [docs/status-transition-reference.md](docs/status-transition-reference.md)
- [docs/deployment-environment-runbook.md](docs/deployment-environment-runbook.md)
- [docs/swagger-runtime-audit.md](docs/swagger-runtime-audit.md)

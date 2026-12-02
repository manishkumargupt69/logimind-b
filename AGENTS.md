# AGENTS.md

Repository-level instructions for AI coding tools working in this codebase.

## Scope

- Apply these instructions across the repository unless a deeper `AGENTS.md` overrides them.
- Treat this file as a short operating guide, not the full architecture or workflow manual.

## Source Of Truth

- Use [docs/project-instructions.md](docs/project-instructions.md) for detailed coding and repository workflow rules.
- Use [docs/project-architecture.md](docs/project-architecture.md) for system structure and architectural context.

## Project Snapshot

- Node.js backend
- Entry point: `app.js`
- Start command: `npm start`
- Test command: `npm test`
- Prisma schema root: `prisma/schema`

## Critical Rules

- Keep business logic inside `app/modules/<domain>/`.
- Put reusable cross-module code in the nearest matching folder under `app/shared/`.
- Keep route registration in `app/routes/` and keep `app/router.js` as a small aggregator.
- Before adding files, check whether the logic already exists in `app/modules/` or `app/shared/`.
- Prefer extending existing modules and helpers over creating duplicate structures.
- Preserve existing API paths, response shapes, Prisma model names, and environment variable names unless the task explicitly requires a change.
- Follow the existing CommonJS style (`require` / `module.exports`) unless the surrounding code clearly uses something else.
- Keep controllers thin, business logic in services, and non-trivial DB queries in repositories.
- Reuse `app/shared/helpers/masterCreator.js` for standard master CRUD flows unless the module has real custom workflow needs.
- Keep Fleet Trip and On Road Maintenance (ORM) search/detail APIs on `masterCreator` (`fetchAllData` / `fetchById`) unless explicitly changed by requirement.
- Follow the existing multilingual patterns already used in the repo; do not invent a parallel translation storage approach.
- Keep Prisma-related changes aligned across schema, service, and repository layers.
- Do not run Prisma generate commands; the developer will run Prisma client generation manually.
- Avoid unrelated edits and broad refactors.
- Do not create extra alias endpoints, duplicate routes, or unrequested fallbacks. Stick strictly to the single canonical API endpoint matching repo conventions, and throw explicit errors if required quick codes or master values are missing instead of falling back.

## Validation And Safety

- Be careful in production-sensitive areas such as auth, public APIs, uploads, logging, jobs, and Prisma access.
- Do not remove auth checks, validation, or logging unless the task explicitly requires it.
- Run `npm test` after meaningful behavior changes when feasible, and clearly mention if tests were not run.

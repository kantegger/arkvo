# AGENTS.md

Guidance for human and AI contributors working in this repository.

## 1. Purpose

Arkvo is a control plane for AI-agent companies — it orchestrates teams of AI agents with org charts, budgets, governance, and task management.

## 2. Repo Map

| Directory | Description |
| --- | --- |
| `server/` | Express REST API and orchestration services |
| `ui/` | React + Vite management dashboard |
| `desktop/` | Electron desktop app with embedded PostgreSQL |
| `cli/` | CLI tool for setup and management |
| `packages/db/` | Drizzle schema, migrations, DB clients |
| `packages/shared/` | Shared types, constants, validators, API paths |
| `packages/adapters/` | Agent runtime adapters (Claude, Codex, Cursor, etc.) |
| `blueprints/` | Company template definitions |
| `skills/` | Agent skill definitions |
| `tests/` | E2E tests |

## 3. Dev Setup

```sh
pnpm install
pnpm dev
```

This starts:

- API + UI: `http://localhost:3100`
- Embedded PostgreSQL database (no external setup needed)

Quick checks:

```sh
curl http://localhost:3100/api/health
curl http://localhost:3100/api/companies
```

## 4. Core Engineering Rules

1. **Keep changes company-scoped.**
Every domain entity must be scoped to a company. Enforce company boundaries in routes and services.

2. **Keep contracts synchronized.**
If you change schema or API behavior, update all impacted layers:
   - `packages/db` — schema and exports
   - `packages/shared` — types, constants, validators
   - `server` — routes and services
   - `ui` — API clients and pages

3. **Preserve control-plane invariants.**
   - Single-assignee task model
   - Atomic task checkout semantics
   - Approval gates for governed actions
   - Budget hard-stop auto-pause behavior
   - Activity logging for mutating actions

## 5. Database Change Workflow

1. Edit `packages/db/src/schema/*.ts`
2. Ensure new tables are exported from `packages/db/src/schema/index.ts`
3. Generate migration: `pnpm db:generate`
4. Validate: `pnpm typecheck`

## 6. Verification Before Hand-off

Run this full check before claiming done:

```sh
pnpm typecheck
pnpm test:run
pnpm build
```

If anything cannot be run, explicitly report what was not run and why.

## 7. API and Auth

- Base path: `/api`
- Board access = full-control operator context
- Agent access uses bearer API keys (`agent_api_keys`), hashed at rest
- Agent keys must not access other companies

When adding endpoints:

- Apply company access checks
- Enforce actor permissions (board vs agent)
- Write activity log entries for mutations
- Return consistent HTTP errors (400/401/403/404/409/422/500)

## 8. UI Guidelines

- Keep routes and nav aligned with the API surface
- Use company selection context for company-scoped pages
- Surface failures clearly — do not silently ignore API errors

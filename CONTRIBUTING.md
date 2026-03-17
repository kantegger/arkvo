# Contributing to Arkvo

Thanks for your interest in contributing! We appreciate both small fixes and thoughtful larger changes.

## Getting Started

```bash
git clone https://github.com/kantegger/arkvo.git
cd arkvo
pnpm install
pnpm dev
```

This starts the API server and UI at `http://localhost:3100` with an embedded PostgreSQL database.

**Requirements:** Node.js 20+, pnpm 9.15+

## Before You Submit

Run the full check locally:

```bash
pnpm typecheck
pnpm test:run
pnpm build
```

## Small, Focused Changes (Fastest to merge)

- Pick **one** clear thing to fix or improve
- Touch the **smallest possible number of files**
- All automated checks pass
- No new lint or test failures

These almost always get merged quickly when they're clean.

## Bigger Changes

For larger or design-impacting changes:

1. **Open an issue first** — describe what you're trying to solve and your rough approach
2. Once there's agreement, build it
3. In your PR, include:
   - Before / after screenshots (or short video for UI changes)
   - Clear description of what and why
   - Manual testing notes
   - All tests passing

## General Rules

- Write clear commit messages
- One PR = one logical change
- Run tests locally before submitting
- Be kind in discussions

## Project Structure

| Directory | Description |
| --- | --- |
| `server/` | Express REST API and orchestration engine |
| `ui/` | React + Vite management dashboard |
| `desktop/` | Electron desktop app |
| `cli/` | CLI tool |
| `packages/db/` | Drizzle ORM schema and migrations |
| `packages/shared/` | Shared types, validators, constants |
| `packages/adapters/` | Agent runtime adapters |
| `blueprints/` | Company template definitions |
| `skills/` | Agent skill definitions |
| `tests/` | E2E tests |

## Database Changes

When changing the data model:

1. Edit `packages/db/src/schema/*.ts`
2. Ensure new tables are exported from `packages/db/src/schema/index.ts`
3. Generate migration: `pnpm db:generate`
4. Validate: `pnpm typecheck`

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

# CLI Reference

Arkvo CLI now supports both:

- instance setup/diagnostics (`onboard`, `doctor`, `configure`, `env`, `allowed-hostname`)
- control-plane client operations (issues, approvals, agents, activity, dashboard)

## Base Usage

Use repo script in development:

```sh
pnpm arkvo --help
```

First-time local bootstrap + run:

```sh
pnpm arkvo run
```

Choose local instance:

```sh
pnpm arkvo run --instance dev
```

## Deployment Modes

Mode taxonomy and design intent are documented in `doc/DEPLOYMENT-MODES.md`.

Current CLI behavior:

- `arkvoonboard` and `arkvoconfigure --section server` set deployment mode in config
- runtime can override mode with `ARKVO_DEPLOYMENT_MODE`
- `arkvorun` and `arkvodoctor` do not yet expose a direct `--mode` flag

Target behavior (planned) is documented in `doc/DEPLOYMENT-MODES.md` section 5.

Allow an authenticated/private hostname (for example custom Tailscale DNS):

```sh
pnpm arkvo allowed-hostname dotta-macbook-pro
```

All client commands support:

- `--data-dir <path>`
- `--api-base <url>`
- `--api-key <token>`
- `--context <path>`
- `--profile <name>`
- `--json`

Company-scoped commands also support `--company-id <id>`.

Use `--data-dir` on any CLI command to isolate all default local state (config/context/db/logs/storage/secrets) away from `~/.arkvo`:

```sh
pnpm arkvo run --data-dir ./tmp/arkvo-dev
pnpm arkvo issue list --data-dir ./tmp/arkvo-dev
```

## Context Profiles

Store local defaults in `~/.arkvo/context.json`:

```sh
pnpm arkvo context set --api-base http://localhost:3100 --company-id <company-id>
pnpm arkvo context show
pnpm arkvo context list
pnpm arkvo context use default
```

To avoid storing secrets in context, set `apiKeyEnvVarName` and keep the key in env:

```sh
pnpm arkvo context set --api-key-env-var-name ARKVO_API_KEY
export ARKVO_API_KEY=...
```

## Company Commands

```sh
pnpm arkvo company list
pnpm arkvo company get <company-id>
pnpm arkvo company delete <company-id-or-prefix> --yes --confirm <same-id-or-prefix>
```

Examples:

```sh
pnpm arkvo company delete PAP --yes --confirm PAP
pnpm arkvo company delete 5cbe79ee-acb3-4597-896e-7662742593cd --yes --confirm 5cbe79ee-acb3-4597-896e-7662742593cd
```

Notes:

- Deletion is server-gated by `ARKVO_ENABLE_COMPANY_DELETION`.
- With agent authentication, company deletion is company-scoped. Use the current company ID/prefix (for example via `--company-id` or `ARKVO_COMPANY_ID`), not another company.

## Issue Commands

```sh
pnpm arkvo issue list --company-id <company-id> [--status todo,in_progress] [--assignee-agent-id <agent-id>] [--match text]
pnpm arkvo issue get <issue-id-or-identifier>
pnpm arkvo issue create --company-id <company-id> --title "..." [--description "..."] [--status todo] [--priority high]
pnpm arkvo issue update <issue-id> [--status in_progress] [--comment "..."]
pnpm arkvo issue comment <issue-id> --body "..." [--reopen]
pnpm arkvo issue checkout <issue-id> --agent-id <agent-id> [--expected-statuses todo,backlog,blocked]
pnpm arkvo issue release <issue-id>
```

## Agent Commands

```sh
pnpm arkvo agent list --company-id <company-id>
pnpm arkvo agent get <agent-id>
pnpm arkvo agent local-cli <agent-id-or-shortname> --company-id <company-id>
```

`agent local-cli` is the quickest way to run local Claude/Codex manually as a Arkvo agent:

- creates a new long-lived agent API key
- installs missing Arkvo skills into `~/.codex/skills` and `~/.claude/skills`
- prints `export ...` lines for `ARKVO_API_URL`, `ARKVO_COMPANY_ID`, `ARKVO_AGENT_ID`, and `ARKVO_API_KEY`

Example for shortname-based local setup:

```sh
pnpm arkvo agent local-cli codexcoder --company-id <company-id>
pnpm arkvo agent local-cli claudecoder --company-id <company-id>
```

## Approval Commands

```sh
pnpm arkvo approval list --company-id <company-id> [--status pending]
pnpm arkvo approval get <approval-id>
pnpm arkvo approval create --company-id <company-id> --type hire_agent --payload '{"name":"..."}' [--issue-ids <id1,id2>]
pnpm arkvo approval approve <approval-id> [--decision-note "..."]
pnpm arkvo approval reject <approval-id> [--decision-note "..."]
pnpm arkvo approval request-revision <approval-id> [--decision-note "..."]
pnpm arkvo approval resubmit <approval-id> [--payload '{"...":"..."}']
pnpm arkvo approval comment <approval-id> --body "..."
```

## Activity Commands

```sh
pnpm arkvo activity list --company-id <company-id> [--agent-id <agent-id>] [--entity-type issue] [--entity-id <id>]
```

## Dashboard Commands

```sh
pnpm arkvo dashboard get --company-id <company-id>
```

## Heartbeat Command

`heartbeat run` now also supports context/api-key options and uses the shared client stack:

```sh
pnpm arkvo heartbeat run --agent-id <agent-id> [--api-base http://localhost:3100] [--api-key <token>]
```

## Local Storage Defaults

Default local instance root is `~/.arkvo/instances/default`:

- config: `~/.arkvo/instances/default/config.json`
- embedded db: `~/.arkvo/instances/default/db`
- logs: `~/.arkvo/instances/default/logs`
- storage: `~/.arkvo/instances/default/data/storage`
- secrets key: `~/.arkvo/instances/default/secrets/master.key`

Override base home or instance with env vars:

```sh
ARKVO_HOME=/custom/home ARKVO_INSTANCE_ID=dev pnpm arkvo run
```

## Storage Configuration

Configure storage provider and settings:

```sh
pnpm arkvo configure --section storage
```

Supported providers:

- `local_disk` (default; local single-user installs)
- `s3` (S3-compatible object storage)

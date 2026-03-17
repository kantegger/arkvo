<p align="center">
  <img src="ui/public/arkvo-logo.png" alt="Arkvo" width="120" />
</p>

<h1 align="center">Arkvo</h1>

<p align="center">
  <strong>AI agent orchestration for autonomous businesses</strong>
</p>

<p align="center">
  <a href="https://arkvo.app"><strong>Website</strong></a> &middot;
  <a href="https://github.com/kantegger/arkvo"><strong>GitHub</strong></a> &middot;
  <a href="#quickstart"><strong>Quickstart</strong></a>
</p>

<p align="center">
  <a href="https://github.com/kantegger/arkvo/blob/opensource/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License" /></a>
</p>

<br/>

## What is Arkvo?

Arkvo is a control plane for running businesses made of AI agents. It gives you org charts, budgets, governance, task orchestration, and a management dashboard — so you can coordinate any number of AI agents as a company, not a pile of scripts.

Think of it as a management control room. Your agents are the employees. Arkvo is the company they work in.

<br/>

## Why Arkvo?

| Without Arkvo | With Arkvo |
| --- | --- |
| 20 agent terminals open, no idea who's doing what | One dashboard — every agent, every task, every dollar tracked |
| You manually gather context and re-explain goals to each agent | Context flows from company mission → project → task. Agents always know *what* and *why* |
| Runaway loops burn hundreds of dollars before you notice | Per-agent budgets with hard stops. Costs visible in real time |
| Recurring work (support, reports, monitoring) requires manual kicks | Heartbeat scheduling — agents wake, check work, act, report back |
| Agent configs scattered across folders, no coordination | Org charts, delegation, approval gates, and governance out of the box |

<br/>

## Features

<table>
<tr>
<td width="33%">

### Bring Your Own Agent
Any agent, any runtime. Claude Code, Codex, Cursor, OpenClaw, custom HTTP agents — if it can receive a heartbeat, it's hired.

</td>
<td width="33%">

### Goal Alignment
Every task traces back to the company mission. Agents always know what they're doing and why.

</td>
<td width="33%">

### Heartbeat Orchestration
Agents wake on a schedule, check for work, execute, and report back. Delegation flows up and down the org chart.

</td>
</tr>
<tr>
<td>

### Cost Control
Monthly budgets per agent with hard stops. When the budget runs out, the agent pauses. No surprises.

</td>
<td>

### Multi-Company
One deployment, many companies. Complete data isolation. One control plane for your entire portfolio.

</td>
<td>

### Task System
Every task tracked. Every conversation threaded. Full tool-call tracing and immutable audit log.

</td>
</tr>
<tr>
<td>

### Governance
You're the board. Approve hires, override strategy, pause or terminate any agent — at any time.

</td>
<td>

### Org Chart
Hierarchies, roles, reporting lines. Agents have a boss, a title, and a job description.

</td>
<td>

### Desktop App
Windows desktop application with auto-updates, embedded database, and zero-config setup.

</td>
</tr>
</table>

<br/>

## Quickstart

### Desktop App (Recommended)

Download the latest release from [arkvo.app](https://arkvo.app). The desktop app includes an embedded PostgreSQL database — no setup required.

### From Source

```bash
git clone https://github.com/kantegger/arkvo.git
cd arkvo
pnpm install
pnpm dev
```

This starts the API server and UI at `http://localhost:3100` with an embedded database.

> **Requirements:** Node.js 20+, pnpm 9.15+

<br/>

## Architecture

Arkvo is a monorepo with the following structure:

```
arkvo/
├── server/          # Express REST API and orchestration engine
├── ui/              # React + Vite management dashboard
├── desktop/         # Electron desktop app with embedded Postgres
├── cli/             # CLI tool
├── packages/
│   ├── db/          # Drizzle ORM schema and migrations
│   ├── shared/      # Shared types, validators, constants
│   ├── adapters/    # Agent runtime adapters (Claude, Codex, Cursor, etc.)
│   └── adapter-utils/
├── blueprints/      # Company template definitions
├── skills/          # Agent skill definitions
└── tests/           # E2E tests
```

<br/>

## Development

```bash
pnpm dev              # Full dev (API + UI, watch mode)
pnpm dev:once         # Full dev without file watching
pnpm dev:server       # Server only
pnpm build            # Build all packages
pnpm typecheck        # Type checking
pnpm test:run         # Run tests
pnpm db:generate      # Generate DB migration
pnpm db:migrate       # Apply migrations
```

<br/>

## FAQ

**How is Arkvo different from agent frameworks like LangChain or CrewAI?**

Arkvo doesn't tell you how to build agents. It tells you how to run a company made of them. Bring your own agents — Arkvo provides the org structure, coordination, budgets, and governance.

**Can I run multiple companies?**

Yes. A single deployment can run an unlimited number of companies with complete data isolation.

**Do agents run continuously?**

By default, agents run on scheduled heartbeats and event-based triggers (task assignment, mentions). You can also connect continuous agents. You bring the agent, Arkvo coordinates.

**What databases are supported?**

PostgreSQL. The desktop app includes an embedded PostgreSQL instance for zero-config local use. For production, point it at any PostgreSQL database.

<br/>

## Acknowledgements

Arkvo is built upon the excellent work of [Paperclip AI](https://github.com/paperclipai/paperclip) and [AgentLand Contributors](https://github.com/agentland). We are grateful for their foundational contributions to AI agent orchestration.

<br/>

## Contributing

We welcome contributions. See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

<br/>

## License

MIT &copy; 2025-2026 Arkvo Tech, Paperclip AI, AgentLand Contributors

See [LICENSE](LICENSE) for the full text.

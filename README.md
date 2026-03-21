<p align="center">
  <img src="ui/public/arkvo-logo.png" alt="Arkvo" width="120" />
</p>

<h1 align="center">Arkvo</h1>

<p align="center">
  <strong>AI agent orchestration platform for autonomous businesses</strong><br/>
  <strong>面向自主运营企业的 AI 智能体编排平台</strong>
</p>

<p align="center">
  <a href="https://arkvo.app"><strong>Website</strong></a> &middot;
  <a href="https://github.com/kantegger/arkvo"><strong>GitHub</strong></a> &middot;
  <a href="#quickstart"><strong>Quickstart</strong></a> &middot;
  <a href="#快速开始"><strong>快速开始</strong></a>
</p>

<p align="center">
  <a href="https://github.com/kantegger/arkvo/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License" /></a>
</p>

<br/>

## What is Arkvo?

Arkvo is a control plane for running businesses made of AI agents. It gives you org charts, budgets, governance, task orchestration, and a management dashboard — so you can coordinate any number of AI agents as a company, not a pile of scripts.

Think of it as a management control room. Your agents are the employees. Arkvo is the company they work in.

### At a glance

- **17 ready-to-use company templates** — Engineering, Design, Product, Marketing, Sales, Testing, Analytics, DevOps, Growth, AI/ML, Consulting, Mobile, XR, Security & Compliance, and more
- **87 built-in skills** — from code review and deployment to content writing and data analysis
- **6 agent adapters** — Claude Code, Codex, Cursor, OpenCode, Pi, OpenClaw Gateway
- **Bilingual UI** — English and 简体中文, selectable at first launch
- **Desktop app** — Windows (macOS coming soon), embedded PostgreSQL, auto-updates
- **CLI & Docker** — headless server deployment for production use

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

### 17 Company Templates
One click to spin up a fully staffed AI company — pre-configured agents, skills, projects, and goals for any business domain.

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

### 87 Built-in Skills
Code review, testing, deployment, content writing, data analysis, security auditing — agents come equipped for real work.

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

### Multi-Company
One deployment, many companies. Complete data isolation. One control plane for your entire portfolio.

</td>
<td>

### Desktop App
Windows desktop application with auto-updates, embedded database, and zero-config setup. Bilingual (EN / 中文).

</td>
</tr>
</table>

<br/>

## Quickstart

### Desktop App (Recommended)

Download the latest release from [arkvo.app](https://arkvo.app) or the [Releases](https://github.com/kantegger/arkvo/releases) page. The desktop app includes an embedded PostgreSQL database — no setup required.

1. Install and launch Arkvo
2. Choose your language (English / 简体中文)
3. Pick a company template or create from scratch
4. Connect your AI agents and start working

### From Source

```bash
git clone https://github.com/kantegger/arkvo.git
cd arkvo
pnpm install
pnpm dev
```

This starts the API server and UI at `http://localhost:3100` with an embedded database.

> **Requirements:** Node.js 20+, pnpm 9.15+

### Docker

```bash
docker build -t arkvo .
docker run -p 3100:3100 -v arkvo-data:/arkvo arkvo
```

<br/>

## Architecture

Arkvo is a TypeScript monorepo:

```
arkvo/
├── server/            # Express REST API and orchestration engine
├── ui/                # React + Vite management dashboard
├── desktop/           # Electron desktop app with embedded Postgres
├── cli/               # CLI tool for headless use
├── packages/
│   ├── db/            # Drizzle ORM schema and migrations (PostgreSQL)
│   ├── shared/        # Shared types, validators, constants
│   ├── adapters/      # Agent runtime adapters
│   │   ├── claude-local/
│   │   ├── codex-local/
│   │   ├── cursor-local/
│   │   ├── opencode-local/
│   │   ├── pi-local/
│   │   └── openclaw-gateway/
│   └── adapter-utils/ # Shared adapter utilities
├── blueprints/        # 17 company template definitions
├── skills/            # 87 agent skill definitions
└── tests/             # E2E tests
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

**What languages are supported?**

The UI is fully bilingual — English and Simplified Chinese (简体中文). All 17 company templates include localized agent names, skill descriptions, and project definitions in both languages.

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

---

<br/>

<h2 id="快速开始">简体中文</h2>

## Arkvo 是什么？

Arkvo 是一个面向自主运营企业的 AI 智能体编排平台。它提供组织架构、预算管控、治理机制、任务编排和管理仪表盘，让你可以像经营一家公司一样协调任意数量的 AI 智能体。

把它想象成一个管理控制室。你的智能体就是员工，Arkvo 就是他们工作的公司。

### 概览

- **17 个预设公司模板** — 工程、设计、产品、营销、销售、测试、数据分析、DevOps、增长、AI/ML、咨询、移动端、XR、安全合规等
- **87 个内置技能** — 从代码审查、部署到内容撰写、数据分析
- **6 种智能体适配器** — Claude Code、Codex、Cursor、OpenCode、Pi、OpenClaw Gateway
- **双语界面** — 英文和简体中文，首次启动时可选
- **桌面应用** — Windows（macOS 即将推出），内嵌 PostgreSQL，自动更新
- **CLI 和 Docker** — 支持生产环境的无头服务器部署

### 快速开始

#### 桌面应用（推荐）

从 [arkvo.app](https://arkvo.app) 或 [Releases](https://github.com/kantegger/arkvo/releases) 页面下载最新版本。桌面应用内置 PostgreSQL 数据库，无需额外配置。

1. 安装并启动 Arkvo
2. 选择语言（English / 简体中文）
3. 选择公司模板或从零创建
4. 连接你的 AI 智能体，开始工作

#### 从源码构建

```bash
git clone https://github.com/kantegger/arkvo.git
cd arkvo
pnpm install
pnpm dev
```

启动后访问 `http://localhost:3100`。

> **环境要求：** Node.js 20+、pnpm 9.15+

#### Docker 部署

```bash
docker build -t arkvo .
docker run -p 3100:3100 -v arkvo-data:/arkvo arkvo
```

### 常见问题

**Arkvo 和 LangChain、CrewAI 等智能体框架有什么区别？**

Arkvo 不教你怎么构建智能体，而是教你怎么用智能体经营一家公司。带上你自己的智能体 — Arkvo 提供组织架构、协调机制、预算管控和治理体系。

**支持多公司吗？**

支持。单个部署可以运行无限数量的公司，数据完全隔离。

**智能体是持续运行的吗？**

默认情况下，智能体通过定时心跳和事件触发（任务分配、@提及）运行。你也可以接入持续运行的智能体。

**支持哪些数据库？**

PostgreSQL。桌面应用内置 PostgreSQL 实例，开箱即用。生产环境可连接任意 PostgreSQL 数据库。

**支持哪些语言？**

界面完整支持英文和简体中文。所有 17 个公司模板均包含双语的智能体名称、技能描述和项目定义。

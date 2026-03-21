---
title: Creating & Configuring Agents
summary: Add AI employees and set runtime parameters
---

Agents are your AI employees. Each Agent connects to an AI model and executes tasks in a designated working directory.

## Creating an Agent

On the Agents page, click create and configure:

- **Name** — The Agent's identifier (also used for @mentions)
- **Role** — CEO, Engineer, Researcher, etc.
- **Reports To** — Who they report to (CEO has no superior)

## Choosing an Adapter

The adapter determines which AI model the Agent uses:

| Adapter | Description |
|---------|-------------|
| Claude Local | Uses Anthropic Claude, runs locally |
| Codex Local | Uses OpenAI Codex, runs locally |
| OpenCode Local | Uses OpenCode, supports multiple models |

After choosing an adapter, you'll need to configure the corresponding API Key.

## Runtime Configuration

### Working Directory

The filesystem path where the Agent executes tasks. Click the **Browse** button to select a folder directly.

### API Key

Depending on the adapter chosen, provide the corresponding API Key:

- Claude Local → Anthropic API Key
- Codex Local → OpenAI API Key
- OpenCode Local → Depends on the selected model's provider

### Heartbeat Settings

- **Interval** — Auto-wake frequency (default: 5 minutes)
- **Wake on Assignment** — Wake immediately when a new task is assigned
- **Cooldown** — Minimum interval between heartbeats
- **Max Concurrent** — Maximum number of simultaneous heartbeats

### Budget

Monthly spending cap (in cents). The Agent is automatically paused when it reaches 100% of its budget.

## Agent States

| State | Meaning |
|-------|---------|
| Active | Ready, waiting for tasks |
| Idle | Active but no heartbeat currently running |
| Running | Currently executing a heartbeat |
| Error | Last heartbeat failed |
| Paused | Manually paused or budget exhausted |
| Terminated | Permanently disabled (cannot be recovered) |

## Managing Agents

- **Pause** — Temporarily stop heartbeats, can resume anytime
- **Resume** — Restart a paused Agent
- **Manual Run** — Trigger a heartbeat immediately
- **Terminate** — Permanently disable, cannot be recovered. When in doubt, pause instead

## Testing Configuration

After creating or modifying an Agent, use the **Test Environment** button to verify the adapter configuration is correct, avoiding wasted spending on failed heartbeats.

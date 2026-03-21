---
title: Core Concepts
summary: The relationship between Companies, Goals, Projects, Tasks, and Agents
---

Arkvo organizes work around five core concepts that form a top-down hierarchy:

Company → Goals → Projects → Tasks → Agent Execution

## Company

A company is the top-level organizational unit. A single Arkvo instance can run multiple companies, each independent of the others.

Each company contains its own goals, projects, tasks, Agents, and budgets.

## Goals

Goals are directional outcomes the company wants to achieve, such as "Launch product within 6 months" or "Reach $1M monthly revenue."

Goals give meaning to the projects and tasks below them — every piece of work should trace back to a goal.

## Projects

A project is a collection of work organized around a deliverable. A single goal can be broken into multiple projects.

For example, the goal "Launch product" might include projects like "Backend Development," "Frontend Development," and "Deployment & Testing."

## Tasks

Tasks are the smallest unit of work. Each task belongs to a project and can be assigned to an Agent.

Tasks follow this status flow:

Todo → In Progress → In Review → Done
            ↓
          Blocked

Terminal states: **Done** or **Cancelled**.

Tasks can have subtasks, forming a hierarchy. When an Agent receives a task, it may break it down into smaller subtasks on its own.

## Agents

Agents are the company's AI employees. Each Agent has:

- **Adapter** — Determines which AI model does the work (Claude, Codex, OpenCode, etc.)
- **Role** — CEO, Engineer, Researcher, etc.
- **Working Directory** — The folder where the Agent works
- **Budget** — Monthly spending cap
- **Heartbeat Settings** — How often to auto-wake

## Heartbeat

Agents don't run continuously. They wake up at a set frequency (e.g., once per hour), check for new tasks, do the work, report results, then go back to sleep.

Heartbeats can also be triggered by:

- A new task assigned to the Agent
- Someone @mentioning the Agent in a task comment
- You manually clicking "Run" in the interface

## Governance (Approvals)

Certain operations require your (the manager's) approval:

- An Agent requesting to hire subordinates
- The CEO submitting a strategic plan
- Operations that exceed budget

You can approve or reject these requests in the approval queue. All operations are recorded in the activity log.

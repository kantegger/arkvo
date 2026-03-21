# UI Overhaul Spec (0.9.x)

Goal: Shift Arkvo from an engineering control panel to an executive operations console. The product should communicate "what matters now" in 10 seconds, with clear actions and reduced visual density.

---

## 1) Global Design Baseline (Batch 1)

### 1.1 Information Hierarchy
- Primary: action-required items (approvals, blockers, budget risk)
- Secondary: recent deliverables + key outcomes
- Tertiary: charts and long lists (collapsed or moved below)

### 1.2 Density & Typography
- Reduce overall density ~40–50%
- Increase base text size to 14–16px
- Section titles: 16–20px, semi-bold
- Key numbers: 24–32px, high contrast
- Reduce gray microtext; avoid <12px unless metadata

### 1.3 Layout / Spacing
- Larger card padding (16–20px)
- Increase vertical rhythm (24–32px between major sections)
- Reduce table-like grids on primary pages

### 1.4 Color Direction (Recommended)
- Keep neutral base; avoid full palette reset
- Use state colors only for action emphasis:
  - Green: delivered / healthy
  - Amber: attention required
  - Red: critical / blocked / over budget
- Avoid dense chart saturation on first screen

### 1.5 Buttons & Actions
- Primary actions must be explicit and placed inside the section they affect
- Secondary actions move to text links or three-dot menus
- Avoid hidden actions on critical paths

### 1.6 Copy Tone (Business-Led)
- Prefer business language over technical terms
  - Example: "Reasons blocking delivery" instead of "errorCategoryStats"
  - Example: "Needs your approval" instead of "pendingApprovals"
- Short, actionable phrases over long descriptions

### 1.7 Time Window Consistency
- Define time windows per section to avoid mixed mental models
  - Deliverables: last 7 days
  - Cost/Budget: month-to-date
  - Errors/Failures: last 7 days

### 1.8 Default Expand/Collapse Rules
- First screen shows only summary + action blocks
- Charts and long lists default collapsed and placed below the fold

### 1.9 Empty & Success States
- Every section must define a positive empty state
  - Example: "No blockers today"
  - Example: "No pending approvals"

### 1.10 Action Placement Rule
- All high-impact actions must live inside the section they affect
- Avoid top-right global actions for critical tasks

---

## 2) Dashboard: "Today Briefing" (Batch 1)

### Purpose
Give executives an immediate summary + next actions.

### Structure (Top to Bottom)

#### A. "What needs your attention" (Top banner / priority card)
- Content:
  - Pending approvals count
  - Blocked tasks count
  - Budget risk (if >80%)
- Actions:
  - "Review approvals"
  - "View blockers"
  - "Pause agents" (only if budget risk)
- Data:
  - pendingApprovals (exists)
  - blockedTasks (exists)
  - costs.monthUtilizationPercent (exists)

#### B. "Recent Deliverables" (2–5 items)
- Show completed tasks with deliverable context
- Data:
  - weeklyDeliverables (exists)
- Fields:
  - title, agent, completed time

#### C. "Cost & Risk" (summary card)
- Month spend vs budget
- Simple risk badge: "Healthy / Watch / Over"
- Data:
  - costs.monthSpendCents / monthBudgetCents

#### D. "In Progress & Blocked" (mini list)
- Top 3 in-progress
- Top 3 blocked
- Data:
  - tasks by status (exists)
  - blockedTasks list (exists)

#### E. Charts (collapsed / below fold)
- Keep charts but move to bottom
- Default collapsed for non-technical users

---

## 3) Approvals: "Decision Cards" (Batch 2)

### Purpose
Make approvals feel like executive decisions, not system chores.

### Structure
- Card shows:
  - Request type in business language
  - Summary of impact
  - Requester identity + timestamp
  - Action buttons with decision note by default (already implemented)

### Visual
- Larger card spacing
- Minimal metadata text
- Emphasis on action buttons

---

## 4) Agents: "Team Status Panel" (Batch 2)

### Purpose
Show who is working on what, and what needs intervention.

### Structure
- Grouped by status:
  - Working
  - Waiting on approval
  - Blocked
  - Idle
- Each agent row:
  - Agent name + role
  - Current task title (or "No task")
  - Health indicator (Healthy / Attention)
  - Action button: "View" or "Wake"

---

## 5) Project Overview: "War Room" (Batch 3)

### Purpose
Show project execution state + blockers + deliverables in one screen.

### Structure
- Project status summary (progress bar + target date)
- Blockers list
- Recent deliverables (files + tasks)
- Active agents on project
- Key metrics (costs / time)

---

## 6) Tasks: "Execution Panel" (Batch 3)

### Purpose
Highlight outcomes before details.

### Structure
- Deliverables section at top
- Task status + blockers
- Comments / activity below

---

## 7) Companies: "Portfolio View" (Batch 3)

### Purpose
Side-by-side visibility for multi-company operators.

### Structure
- Top summary bar (agents / running / spend / failures)
- Each card:
  - Budget utilization
  - Weekly deliverables
  - Running agents count
  - Failures count

---

## 8) Implementation Order

Batch 1:
- Global baseline variables
- Dashboard

Batch 2:
- Approvals
- Agents

Batch 3:
- Project Overview
- Tasks
- Companies

---

## 9) Data Gaps & API Notes

Existing data already covers ~70% of required sections.
Potential additions:
- Attention summary endpoint for "needs action" (optional)
- Risk level field in dashboard response (optional)

---

## 10) Success Criteria

- 10 seconds: user knows what to act on
- 30 minutes: user sees first deliverable
- Non-technical user can navigate without confusion

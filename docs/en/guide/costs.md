---
title: Costs & Budgets
summary: Monitor spending, set budget caps
---

Arkvo tracks every AI model call expense for each Agent and uses budgets to prevent cost overruns.

## Cost Tracking

Each time an Agent heartbeat executes, Arkvo records:

- The AI provider and model called
- Input / output token counts
- The corresponding dollar cost

This data is aggregated by calendar month.

## Setting Budgets

### Company Budget

Set an overall monthly budget cap in company settings.

### Agent Budget

Set an individual monthly budget on each Agent's configuration page.

## Budget Enforcement

| Threshold | Behavior |
|-----------|----------|
| 80% | Soft warning — Agent is prompted to prioritize critical tasks |
| 100% | Hard stop — Agent is automatically paused, no more heartbeats |

An Agent paused due to budget can be restored by:

- Increasing its budget allocation
- Waiting for the next calendar month when the budget resets

## Viewing Costs on the Dashboard

The dashboard shows:

- Company total spending vs. budget for the current month
- Spending breakdown by Agent
- Burn rate trends

## Best Practices

- Start with conservative budgets and adjust after observing results
- Regularly check the dashboard for spending anomalies
- Key Agents (like the CEO) may need higher budgets
- If an Agent is frequently paused for budget, either the budget is too low or there are too many tasks

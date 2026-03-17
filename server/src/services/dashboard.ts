import { and, desc, eq, gte, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, approvals, companies, costEvents, heartbeatRuns, tasks } from "@arkvo/db";
import { notFound } from "../errors.js";

export function dashboardService(db: Db) {
  return {
    summary: async (companyId: string) => {
      const company = await db
        .select()
        .from(companies)
        .where(eq(companies.id, companyId))
        .then((rows) => rows[0] ?? null);

      if (!company) throw notFound("Company not found");

      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const weekStart = new Date(now);
      weekStart.setDate(weekStart.getDate() - 7);

      // Run all queries in parallel
      const [
        agentRows,
        taskRows,
        pendingApprovalCount,
        staleTaskCount,
        monthSpendResult,
        weeklyDeliverables,
        blockedTaskRows,
        costByAgentRows,
        errorCategoryRows,
        pendingApprovalRows,
      ] = await Promise.all([
        // Agent counts by status
        db.select({ status: agents.status, count: sql<number>`count(*)` })
          .from(agents)
          .where(eq(agents.companyId, companyId))
          .groupBy(agents.status),

        // Task counts by status
        db.select({ status: tasks.status, count: sql<number>`count(*)` })
          .from(tasks)
          .where(eq(tasks.companyId, companyId))
          .groupBy(tasks.status),

        // Pending approval count
        db.select({ count: sql<number>`count(*)` })
          .from(approvals)
          .where(and(eq(approvals.companyId, companyId), eq(approvals.status, "pending")))
          .then((rows) => Number(rows[0]?.count ?? 0)),

        // Stale tasks (in_progress > 1 hour)
        (() => {
          const staleCutoff = new Date(Date.now() - 60 * 60 * 1000);
          return db.select({ count: sql<number>`count(*)` })
            .from(tasks)
            .where(and(
              eq(tasks.companyId, companyId),
              eq(tasks.status, "in_progress"),
              sql`${tasks.startedAt} < ${staleCutoff.toISOString()}`,
            ))
            .then((rows) => Number(rows[0]?.count ?? 0));
        })(),

        // Monthly spend
        db.select({ monthSpend: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int` })
          .from(costEvents)
          .where(and(eq(costEvents.companyId, companyId), gte(costEvents.occurredAt, monthStart)))
          .then((rows) => Number(rows[0]?.monthSpend ?? 0)),

        // Weekly deliverables (done tasks in last 7 days, max 8)
        db.select({
          id: tasks.id,
          identifier: tasks.identifier,
          title: tasks.title,
          completedAt: tasks.completedAt,
          assigneeAgentId: tasks.assigneeAgentId,
        })
          .from(tasks)
          .where(and(
            eq(tasks.companyId, companyId),
            eq(tasks.status, "done"),
            gte(tasks.completedAt, weekStart),
          ))
          .orderBy(desc(tasks.completedAt))
          .limit(8),

        // Blocked tasks (with assignee info, max 10)
        db.select({
          id: tasks.id,
          identifier: tasks.identifier,
          title: tasks.title,
          assigneeAgentId: tasks.assigneeAgentId,
          updatedAt: tasks.updatedAt,
          priority: tasks.priority,
        })
          .from(tasks)
          .where(and(eq(tasks.companyId, companyId), eq(tasks.status, "blocked")))
          .orderBy(desc(tasks.updatedAt))
          .limit(10),

        // Cost by agent (this month, top 6)
        db.select({
          agentId: costEvents.agentId,
          costCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
        })
          .from(costEvents)
          .where(and(
            eq(costEvents.companyId, companyId),
            gte(costEvents.occurredAt, monthStart),
            isNotNull(costEvents.agentId),
          ))
          .groupBy(costEvents.agentId)
          .orderBy(desc(sql`sum(${costEvents.costCents})`))
          .limit(6),

        // Error category stats (last 7 days)
        db.select({
          errorCategory: heartbeatRuns.errorCategory,
          count: sql<number>`count(*)`,
        })
          .from(heartbeatRuns)
          .where(and(
            eq(heartbeatRuns.companyId, companyId),
            inArray(heartbeatRuns.status, ["failed", "timed_out"]),
            gte(heartbeatRuns.finishedAt, weekStart),
            isNotNull(heartbeatRuns.errorCategory),
          ))
          .groupBy(heartbeatRuns.errorCategory)
          .orderBy(desc(sql`count(*)`)),

        // Pending approvals detail (max 5)
        db.select({
          id: approvals.id,
          type: approvals.type,
          requestedByAgentId: approvals.requestedByAgentId,
          status: approvals.status,
          createdAt: approvals.createdAt,
        })
          .from(approvals)
          .where(and(
            eq(approvals.companyId, companyId),
            inArray(approvals.status, ["pending", "revision_requested"]),
          ))
          .orderBy(desc(approvals.createdAt))
          .limit(5),
      ]);

      // Process agent counts
      const agentCounts: Record<string, number> = { active: 0, running: 0, paused: 0, error: 0 };
      for (const row of agentRows) {
        const count = Number(row.count);
        const bucket = row.status === "idle" ? "active" : row.status;
        agentCounts[bucket] = (agentCounts[bucket] ?? 0) + count;
      }

      // Process task counts
      const taskCounts: Record<string, number> = { open: 0, inProgress: 0, blocked: 0, done: 0 };
      for (const row of taskRows) {
        const count = Number(row.count);
        if (row.status === "in_progress") taskCounts.inProgress += count;
        if (row.status === "blocked") taskCounts.blocked += count;
        if (row.status === "done") taskCounts.done += count;
        if (row.status !== "done" && row.status !== "cancelled") taskCounts.open += count;
      }

      const monthSpendCents = monthSpendResult;
      const utilization =
        company.budgetMonthlyCents > 0
          ? (monthSpendCents / company.budgetMonthlyCents) * 100
          : 0;

      // Resolve agent names for cost breakdown
      const agentIds = [
        ...new Set([
          ...costByAgentRows.map((r) => r.agentId).filter(Boolean),
          ...weeklyDeliverables.map((t) => t.assigneeAgentId).filter(Boolean),
          ...blockedTaskRows.map((t) => t.assigneeAgentId).filter(Boolean),
          ...pendingApprovalRows.map((a) => a.requestedByAgentId).filter(Boolean),
        ]),
      ] as string[];

      const agentNameMap = new Map<string, string>();
      if (agentIds.length > 0) {
        const agentNames = await db
          .select({ id: agents.id, name: agents.name })
          .from(agents)
          .where(inArray(agents.id, agentIds));
        for (const a of agentNames) agentNameMap.set(a.id, a.name);
      }

      return {
        companyId,
        agents: {
          active: agentCounts.active,
          running: agentCounts.running,
          paused: agentCounts.paused,
          error: agentCounts.error,
        },
        tasks: taskCounts,
        costs: {
          monthSpendCents,
          monthBudgetCents: company.budgetMonthlyCents,
          monthUtilizationPercent: Number(utilization.toFixed(2)),
        },
        pendingApprovals: pendingApprovalCount,
        staleTasks: staleTaskCount,

        // New enriched sections
        weeklyDeliverables: weeklyDeliverables.map((t) => ({
          id: t.id,
          identifier: t.identifier,
          title: t.title,
          completedAt: t.completedAt,
          agentName: t.assigneeAgentId ? agentNameMap.get(t.assigneeAgentId) ?? null : null,
        })),
        blockedTasks: blockedTaskRows.map((t) => ({
          id: t.id,
          identifier: t.identifier,
          title: t.title,
          priority: t.priority,
          updatedAt: t.updatedAt,
          agentName: t.assigneeAgentId ? agentNameMap.get(t.assigneeAgentId) ?? null : null,
        })),
        costByAgent: costByAgentRows.map((r) => ({
          agentId: r.agentId,
          agentName: r.agentId ? agentNameMap.get(r.agentId) ?? null : null,
          costCents: Number(r.costCents),
        })),
        errorCategoryStats: errorCategoryRows.map((r) => ({
          category: r.errorCategory,
          count: Number(r.count),
        })),
        pendingApprovalDetails: pendingApprovalRows.map((a) => ({
          id: a.id,
          type: a.type,
          status: a.status,
          createdAt: a.createdAt,
          requesterName: a.requestedByAgentId ? agentNameMap.get(a.requestedByAgentId) ?? null : null,
        })),
      };
    },
  };
}

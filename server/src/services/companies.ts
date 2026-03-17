import { and, eq, count, gte, inArray, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import {
  companies,
  agents,
  agentApiKeys,
  agentRuntimeState,
  agentTaskSessions,
  agentWakeupRequests,
  tasks,
  taskComments,
  projects,
  goals,
  heartbeatRuns,
  heartbeatRunEvents,
  costEvents,
  approvalComments,
  approvals,
  activityLog,
  companySecrets,
  joinRequests,
  invites,
  principalPermissionGrants,
  companyMemberships,
} from "@arkvo/db";

export function companyService(db: Db) {
  const TASK_PREFIX_FALLBACK = "CMP";

  function deriveTaskPrefixBase(name: string) {
    const normalized = name.toUpperCase().replace(/[^A-Z]/g, "");
    return normalized.slice(0, 3) || TASK_PREFIX_FALLBACK;
  }

  function suffixForAttempt(attempt: number) {
    if (attempt <= 1) return "";
    return "A".repeat(attempt - 1);
  }

  function isTaskPrefixConflict(error: unknown) {
    const constraint = typeof error === "object" && error !== null && "constraint" in error
      ? (error as { constraint?: string }).constraint
      : typeof error === "object" && error !== null && "constraint_name" in error
        ? (error as { constraint_name?: string }).constraint_name
        : undefined;
    return typeof error === "object"
      && error !== null
      && "code" in error
      && (error as { code?: string }).code === "23505"
      && constraint === "companies_task_prefix_idx";
  }

  async function createCompanyWithUniquePrefix(data: typeof companies.$inferInsert) {
    const base = deriveTaskPrefixBase(data.name);
    let suffix = 1;
    while (suffix < 10000) {
      const candidate = `${base}${suffixForAttempt(suffix)}`;
      try {
        const rows = await db
          .insert(companies)
          .values({ ...data, taskPrefix: candidate })
          .returning();
        return rows[0];
      } catch (error) {
        if (!isTaskPrefixConflict(error)) throw error;
      }
      suffix += 1;
    }
    throw new Error("Unable to allocate unique task prefix");
  }

  return {
    list: () => db.select().from(companies),

    getById: (id: string) =>
      db
        .select()
        .from(companies)
        .where(eq(companies.id, id))
        .then((rows) => rows[0] ?? null),

    create: async (data: typeof companies.$inferInsert) => createCompanyWithUniquePrefix(data),

    update: (id: string, data: Partial<typeof companies.$inferInsert>) =>
      db
        .update(companies)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(companies.id, id))
        .returning()
        .then((rows) => rows[0] ?? null),

    archive: (id: string) =>
      db
        .update(companies)
        .set({ status: "archived", updatedAt: new Date() })
        .where(eq(companies.id, id))
        .returning()
        .then((rows) => rows[0] ?? null),

    remove: (id: string) =>
      db.transaction(async (tx) => {
        // Delete from child tables in dependency order
        await tx.delete(heartbeatRunEvents).where(eq(heartbeatRunEvents.companyId, id));
        await tx.delete(agentTaskSessions).where(eq(agentTaskSessions.companyId, id));
        await tx.delete(heartbeatRuns).where(eq(heartbeatRuns.companyId, id));
        await tx.delete(agentWakeupRequests).where(eq(agentWakeupRequests.companyId, id));
        await tx.delete(agentApiKeys).where(eq(agentApiKeys.companyId, id));
        await tx.delete(agentRuntimeState).where(eq(agentRuntimeState.companyId, id));
        await tx.delete(taskComments).where(eq(taskComments.companyId, id));
        await tx.delete(costEvents).where(eq(costEvents.companyId, id));
        await tx.delete(approvalComments).where(eq(approvalComments.companyId, id));
        await tx.delete(approvals).where(eq(approvals.companyId, id));
        await tx.delete(companySecrets).where(eq(companySecrets.companyId, id));
        await tx.delete(joinRequests).where(eq(joinRequests.companyId, id));
        await tx.delete(invites).where(eq(invites.companyId, id));
        await tx.delete(principalPermissionGrants).where(eq(principalPermissionGrants.companyId, id));
        await tx.delete(companyMemberships).where(eq(companyMemberships.companyId, id));
        await tx.delete(tasks).where(eq(tasks.companyId, id));
        await tx.delete(goals).where(eq(goals.companyId, id));
        await tx.delete(projects).where(eq(projects.companyId, id));
        await tx.delete(agents).where(eq(agents.companyId, id));
        await tx.delete(activityLog).where(eq(activityLog.companyId, id));
        const rows = await tx
          .delete(companies)
          .where(eq(companies.id, id))
          .returning();
        return rows[0] ?? null;
      }),

    stats: () => {
      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const weekStart = new Date(now);
      weekStart.setDate(weekStart.getDate() - 7);

      return Promise.all([
        db.select({ companyId: agents.companyId, count: count() })
          .from(agents)
          .groupBy(agents.companyId),
        db.select({ companyId: tasks.companyId, count: count() })
          .from(tasks)
          .groupBy(tasks.companyId),
        // Monthly cost per company
        db.select({
          companyId: costEvents.companyId,
          costCents: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
        })
          .from(costEvents)
          .where(gte(costEvents.occurredAt, monthStart))
          .groupBy(costEvents.companyId),
        // Completed tasks this week per company
        db.select({ companyId: tasks.companyId, count: count() })
          .from(tasks)
          .where(and(eq(tasks.status, "done"), gte(tasks.completedAt, weekStart)))
          .groupBy(tasks.companyId),
        // Running agents per company
        db.select({ companyId: agents.companyId, count: count() })
          .from(agents)
          .where(eq(agents.status, "running"))
          .groupBy(agents.companyId),
        // Failed runs this week per company
        db.select({
          companyId: heartbeatRuns.companyId,
          count: count(),
        })
          .from(heartbeatRuns)
          .where(and(
            inArray(heartbeatRuns.status, ["failed", "timed_out"]),
            gte(heartbeatRuns.finishedAt, weekStart),
          ))
          .groupBy(heartbeatRuns.companyId),
      ]).then(([agentRows, taskRows, costRows, doneRows, runningRows, failedRows]) => {
        const result: Record<string, {
          agentCount: number;
          taskCount: number;
          monthSpendCents: number;
          weeklyDoneCount: number;
          runningAgents: number;
          weeklyFailedRuns: number;
        }> = {};

        const ensure = (id: string) => {
          if (!result[id]) {
            result[id] = {
              agentCount: 0, taskCount: 0,
              monthSpendCents: 0, weeklyDoneCount: 0,
              runningAgents: 0, weeklyFailedRuns: 0,
            };
          }
          return result[id];
        };

        for (const row of agentRows) ensure(row.companyId).agentCount = row.count;
        for (const row of taskRows) ensure(row.companyId).taskCount = row.count;
        for (const row of costRows) ensure(row.companyId).monthSpendCents = Number(row.costCents);
        for (const row of doneRows) ensure(row.companyId).weeklyDoneCount = row.count;
        for (const row of runningRows) ensure(row.companyId).runningAgents = row.count;
        for (const row of failedRows) ensure(row.companyId).weeklyFailedRuns = row.count;

        return result;
      });
    },
  };
}

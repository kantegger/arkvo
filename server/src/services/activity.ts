import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { activityLog, heartbeatRuns, tasks } from "@arkvo/db";

export interface ActivityFilters {
  companyId: string;
  agentId?: string;
  entityType?: string;
  entityId?: string;
}

export function activityService(db: Db) {
  const taskIdAsText = sql<string>`${tasks.id}::text`;
  return {
    list: (filters: ActivityFilters) => {
      const conditions = [eq(activityLog.companyId, filters.companyId)];

      if (filters.agentId) {
        conditions.push(eq(activityLog.agentId, filters.agentId));
      }
      if (filters.entityType) {
        conditions.push(eq(activityLog.entityType, filters.entityType));
      }
      if (filters.entityId) {
        conditions.push(eq(activityLog.entityId, filters.entityId));
      }

      return db
        .select({ activityLog })
        .from(activityLog)
        .leftJoin(
          tasks,
          and(
            eq(activityLog.entityType, sql`'task'`),
            eq(activityLog.entityId, taskIdAsText),
          ),
        )
        .where(
          and(
            ...conditions,
            or(
              sql`${activityLog.entityType} != 'task'`,
              isNull(tasks.hiddenAt),
            ),
          ),
        )
        .orderBy(desc(activityLog.createdAt))
        .then((rows) => rows.map((r) => r.activityLog));
    },

    forTask: (taskId: string) =>
      db
        .select()
        .from(activityLog)
        .where(
          and(
            eq(activityLog.entityType, "task"),
            eq(activityLog.entityId, taskId),
          ),
        )
        .orderBy(desc(activityLog.createdAt)),

    runsForTask: (companyId: string, taskId: string) =>
      db
        .select({
          runId: heartbeatRuns.id,
          status: heartbeatRuns.status,
          agentId: heartbeatRuns.agentId,
          startedAt: heartbeatRuns.startedAt,
          finishedAt: heartbeatRuns.finishedAt,
          createdAt: heartbeatRuns.createdAt,
          invocationSource: heartbeatRuns.invocationSource,
          usageJson: heartbeatRuns.usageJson,
          resultJson: heartbeatRuns.resultJson,
        })
        .from(heartbeatRuns)
        .where(
          and(
            eq(heartbeatRuns.companyId, companyId),
            or(
              sql`${heartbeatRuns.contextSnapshot} ->> 'taskId' = ${taskId}`,
              sql`exists (
                select 1
                from ${activityLog}
                where ${activityLog.companyId} = ${companyId}
                  and ${activityLog.entityType} = 'task'
                  and ${activityLog.entityId} = ${taskId}
                  and ${activityLog.runId} = ${heartbeatRuns.id}
              )`,
            ),
          ),
        )
        .orderBy(desc(heartbeatRuns.createdAt)),

    tasksForRun: async (runId: string) => {
      const run = await db
        .select({
          companyId: heartbeatRuns.companyId,
          contextSnapshot: heartbeatRuns.contextSnapshot,
        })
        .from(heartbeatRuns)
        .where(eq(heartbeatRuns.id, runId))
        .then((rows) => rows[0] ?? null);
      if (!run) return [];

      const fromActivity = await db
        .selectDistinctOn([taskIdAsText], {
          taskId: tasks.id,
          identifier: tasks.identifier,
          title: tasks.title,
          status: tasks.status,
          priority: tasks.priority,
        })
        .from(activityLog)
        .innerJoin(tasks, eq(activityLog.entityId, taskIdAsText))
        .where(
          and(
            eq(activityLog.companyId, run.companyId),
            eq(activityLog.runId, runId),
            eq(activityLog.entityType, "task"),
            isNull(tasks.hiddenAt),
          ),
        )
        .orderBy(taskIdAsText);

      const context = run.contextSnapshot;
      const contextTaskId =
        context && typeof context === "object" && typeof (context as Record<string, unknown>).taskId === "string"
          ? ((context as Record<string, unknown>).taskId as string)
          : null;
      if (!contextTaskId) return fromActivity;
      if (fromActivity.some((task) => task.taskId === contextTaskId)) return fromActivity;

      const fromContext = await db
        .select({
          taskId: tasks.id,
          identifier: tasks.identifier,
          title: tasks.title,
          status: tasks.status,
          priority: tasks.priority,
        })
        .from(tasks)
        .where(
          and(
            eq(tasks.companyId, run.companyId),
            eq(tasks.id, contextTaskId),
            isNull(tasks.hiddenAt),
          ),
        )
        .then((rows) => rows[0] ?? null);

      if (!fromContext) return fromActivity;
      return [fromContext, ...fromActivity];
    },

    create: (data: typeof activityLog.$inferInsert) =>
      db
        .insert(activityLog)
        .values(data)
        .returning()
        .then((rows) => rows[0]),
  };
}

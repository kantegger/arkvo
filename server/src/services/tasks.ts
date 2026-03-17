import { and, asc, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import {
  agents,
  assets,
  companies,
  companyMemberships,
  goals,
  heartbeatRuns,
  taskAttachments,
  taskDependencies,
  taskLabels,
  taskComments,
  taskReadStates,
  tasks,
  labels,
  projectWorkspaces,
  projects,
} from "@arkvo/db";
import { extractProjectMentionIds } from "@arkvo/shared";
import { conflict, notFound, unprocessable } from "../errors.js";

const ALL_TASK_STATUSES = ["backlog", "todo", "in_progress", "in_review", "blocked", "done", "cancelled"];

function assertTransition(from: string, to: string) {
  if (from === to) return;
  if (!ALL_TASK_STATUSES.includes(to)) {
    throw conflict(`Unknown task status: ${to}`);
  }
}

function applyStatusSideEffects(
  status: string | undefined,
  patch: Partial<typeof tasks.$inferInsert>,
): Partial<typeof tasks.$inferInsert> {
  if (!status) return patch;

  if (status === "in_progress" && !patch.startedAt) {
    patch.startedAt = new Date();
  }
  if (status === "done") {
    patch.completedAt = new Date();
  }
  if (status === "cancelled") {
    patch.cancelledAt = new Date();
  }
  return patch;
}

export interface TaskFilters {
  status?: string;
  assigneeAgentId?: string;
  assigneeUserId?: string;
  touchedByUserId?: string;
  unreadForUserId?: string;
  projectId?: string;
  labelId?: string;
  q?: string;
}

type TaskRow = typeof tasks.$inferSelect;
type TaskLabelRow = typeof labels.$inferSelect;
type TaskActiveRunRow = {
  id: string;
  status: string;
  agentId: string;
  invocationSource: string;
  triggerDetail: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
};
type TaskDependencyRow = {
  blockedByTaskId: string;
  identifier: string | null;
  title: string;
  status: string;
};
type TaskWithLabels = TaskRow & { labels: TaskLabelRow[]; labelIds: string[]; blockedByTasks: TaskDependencyRow[]; blockedByTaskIds: string[] };
type TaskWithLabelsAndRun = TaskWithLabels & { activeRun: TaskActiveRunRow | null };
type TaskUserCommentStats = {
  taskId: string;
  myLastCommentAt: Date | null;
  lastExternalCommentAt: Date | null;
};
type TaskUserContextInput = {
  createdByUserId: string | null;
  assigneeUserId: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
};

function sameRunLock(checkoutRunId: string | null, actorRunId: string | null) {
  if (actorRunId) return checkoutRunId === actorRunId;
  return checkoutRunId == null;
}

const TERMINAL_HEARTBEAT_RUN_STATUSES = new Set(["succeeded", "failed", "cancelled", "timed_out"]);

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function touchedByUserCondition(companyId: string, userId: string) {
  return sql<boolean>`
    (
      ${tasks.createdByUserId} = ${userId}
      OR ${tasks.assigneeUserId} = ${userId}
      OR EXISTS (
        SELECT 1
        FROM ${taskReadStates}
        WHERE ${taskReadStates.taskId} = ${tasks.id}
          AND ${taskReadStates.companyId} = ${companyId}
          AND ${taskReadStates.userId} = ${userId}
      )
      OR EXISTS (
        SELECT 1
        FROM ${taskComments}
        WHERE ${taskComments.taskId} = ${tasks.id}
          AND ${taskComments.companyId} = ${companyId}
          AND ${taskComments.authorUserId} = ${userId}
      )
    )
  `;
}

function myLastCommentAtExpr(companyId: string, userId: string) {
  return sql<Date | null>`
    (
      SELECT MAX(${taskComments.createdAt})
      FROM ${taskComments}
      WHERE ${taskComments.taskId} = ${tasks.id}
        AND ${taskComments.companyId} = ${companyId}
        AND ${taskComments.authorUserId} = ${userId}
    )
  `;
}

function myLastReadAtExpr(companyId: string, userId: string) {
  return sql<Date | null>`
    (
      SELECT MAX(${taskReadStates.lastReadAt})
      FROM ${taskReadStates}
      WHERE ${taskReadStates.taskId} = ${tasks.id}
        AND ${taskReadStates.companyId} = ${companyId}
        AND ${taskReadStates.userId} = ${userId}
    )
  `;
}

function myLastTouchAtExpr(companyId: string, userId: string) {
  const myLastCommentAt = myLastCommentAtExpr(companyId, userId);
  const myLastReadAt = myLastReadAtExpr(companyId, userId);
  return sql<Date | null>`
    GREATEST(
      COALESCE(${myLastCommentAt}, to_timestamp(0)),
      COALESCE(${myLastReadAt}, to_timestamp(0)),
      COALESCE(CASE WHEN ${tasks.createdByUserId} = ${userId} THEN ${tasks.createdAt} ELSE NULL END, to_timestamp(0)),
      COALESCE(CASE WHEN ${tasks.assigneeUserId} = ${userId} THEN ${tasks.updatedAt} ELSE NULL END, to_timestamp(0))
    )
  `;
}

function unreadForUserCondition(companyId: string, userId: string) {
  const touchedCondition = touchedByUserCondition(companyId, userId);
  const myLastTouchAt = myLastTouchAtExpr(companyId, userId);
  return sql<boolean>`
    (
      ${touchedCondition}
      AND EXISTS (
        SELECT 1
        FROM ${taskComments}
        WHERE ${taskComments.taskId} = ${tasks.id}
          AND ${taskComments.companyId} = ${companyId}
          AND (
            ${taskComments.authorUserId} IS NULL
            OR ${taskComments.authorUserId} <> ${userId}
          )
          AND ${taskComments.createdAt} > ${myLastTouchAt}
      )
    )
  `;
}

export function deriveTaskUserContext(
  task: TaskUserContextInput,
  userId: string,
  stats:
    | {
      myLastCommentAt: Date | string | null;
      myLastReadAt: Date | string | null;
      lastExternalCommentAt: Date | string | null;
    }
    | null
    | undefined,
) {
  const normalizeDate = (value: Date | string | null | undefined) => {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const myLastCommentAt = normalizeDate(stats?.myLastCommentAt);
  const myLastReadAt = normalizeDate(stats?.myLastReadAt);
  const createdTouchAt = task.createdByUserId === userId ? normalizeDate(task.createdAt) : null;
  const assignedTouchAt = task.assigneeUserId === userId ? normalizeDate(task.updatedAt) : null;
  const myLastTouchAt = [myLastCommentAt, myLastReadAt, createdTouchAt, assignedTouchAt]
    .filter((value): value is Date => value instanceof Date)
    .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;
  const lastExternalCommentAt = normalizeDate(stats?.lastExternalCommentAt);
  const isUnreadForMe = Boolean(
    myLastTouchAt &&
    lastExternalCommentAt &&
    lastExternalCommentAt.getTime() > myLastTouchAt.getTime(),
  );

  return {
    myLastTouchAt,
    lastExternalCommentAt,
    isUnreadForMe,
  };
}

async function labelMapForTasks(dbOrTx: any, taskIds: string[]): Promise<Map<string, TaskLabelRow[]>> {
  const map = new Map<string, TaskLabelRow[]>();
  if (taskIds.length === 0) return map;
  const rows = await dbOrTx
    .select({
      taskId: taskLabels.taskId,
      label: labels,
    })
    .from(taskLabels)
    .innerJoin(labels, eq(taskLabels.labelId, labels.id))
    .where(inArray(taskLabels.taskId, taskIds))
    .orderBy(asc(labels.name), asc(labels.id));

  for (const row of rows) {
    const existing = map.get(row.taskId);
    if (existing) existing.push(row.label);
    else map.set(row.taskId, [row.label]);
  }
  return map;
}

async function dependencyMapForTasks(
  dbOrTx: any,
  taskIds: string[],
): Promise<Map<string, TaskDependencyRow[]>> {
  const map = new Map<string, TaskDependencyRow[]>();
  if (taskIds.length === 0) return map;
  const rows = await dbOrTx
    .select({
      taskId: taskDependencies.taskId,
      blockedByTaskId: taskDependencies.blockedByTaskId,
      identifier: tasks.identifier,
      title: tasks.title,
      status: tasks.status,
    })
    .from(taskDependencies)
    .innerJoin(tasks, eq(taskDependencies.blockedByTaskId, tasks.id))
    .where(inArray(taskDependencies.taskId, taskIds))
    .orderBy(asc(tasks.identifier), asc(tasks.id));

  for (const row of rows) {
    const dep: TaskDependencyRow = {
      blockedByTaskId: row.blockedByTaskId,
      identifier: row.identifier,
      title: row.title,
      status: row.status,
    };
    const existing = map.get(row.taskId);
    if (existing) existing.push(dep);
    else map.set(row.taskId, [dep]);
  }
  return map;
}

async function withTaskLabels(dbOrTx: any, rows: TaskRow[]): Promise<TaskWithLabels[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [labelsByTaskId, depsByTaskId] = await Promise.all([
    labelMapForTasks(dbOrTx, ids),
    dependencyMapForTasks(dbOrTx, ids),
  ]);
  return rows.map((row) => {
    const taskLabels = labelsByTaskId.get(row.id) ?? [];
    const deps = depsByTaskId.get(row.id) ?? [];
    return {
      ...row,
      labels: taskLabels,
      labelIds: taskLabels.map((label) => label.id),
      blockedByTasks: deps,
      blockedByTaskIds: deps.map((d) => d.blockedByTaskId),
    };
  });
}

const ACTIVE_RUN_STATUSES = ["queued", "running"];

async function activeRunMapForTasks(
  dbOrTx: any,
  taskRows: TaskWithLabels[],
): Promise<Map<string, TaskActiveRunRow>> {
  const map = new Map<string, TaskActiveRunRow>();
  const runIds = taskRows
    .map((row) => row.executionRunId)
    .filter((id): id is string => id != null);
  if (runIds.length === 0) return map;

  const rows = await dbOrTx
    .select({
      id: heartbeatRuns.id,
      status: heartbeatRuns.status,
      agentId: heartbeatRuns.agentId,
      invocationSource: heartbeatRuns.invocationSource,
      triggerDetail: heartbeatRuns.triggerDetail,
      startedAt: heartbeatRuns.startedAt,
      finishedAt: heartbeatRuns.finishedAt,
      createdAt: heartbeatRuns.createdAt,
    })
    .from(heartbeatRuns)
    .where(
      and(
        inArray(heartbeatRuns.id, runIds),
        inArray(heartbeatRuns.status, ACTIVE_RUN_STATUSES),
      ),
    );

  for (const row of rows) {
    map.set(row.id, row);
  }
  return map;
}

function withActiveRuns(
  taskRows: TaskWithLabels[],
  runMap: Map<string, TaskActiveRunRow>,
): TaskWithLabelsAndRun[] {
  return taskRows.map((row) => ({
    ...row,
    activeRun: row.executionRunId ? (runMap.get(row.executionRunId) ?? null) : null,
  }));
}

/**
 * Cycle detection: would adding taskId→blockedByTaskId create a cycle?
 * We BFS from blockedByTaskId following its own blockedBy edges.
 * If we reach taskId, there would be a cycle.
 */
async function detectCycle(dbOrTx: any, taskId: string, blockedByTaskId: string): Promise<boolean> {
  const visited = new Set<string>();
  const queue = [blockedByTaskId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === taskId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    const deps = await dbOrTx
      .select({ blockedByTaskId: taskDependencies.blockedByTaskId })
      .from(taskDependencies)
      .where(eq(taskDependencies.taskId, current));
    for (const dep of deps) {
      if (!visited.has(dep.blockedByTaskId)) {
        queue.push(dep.blockedByTaskId);
      }
    }
  }
  return false;
}

export function taskService(db: Db) {
  async function assertAssignableAgent(companyId: string, agentId: string) {
    const assignee = await db
      .select({
        id: agents.id,
        companyId: agents.companyId,
        status: agents.status,
      })
      .from(agents)
      .where(eq(agents.id, agentId))
      .then((rows) => rows[0] ?? null);

    if (!assignee) throw notFound("Assignee agent not found");
    if (assignee.companyId !== companyId) {
      throw unprocessable("Assignee must belong to same company");
    }
    if (assignee.status === "pending_approval") {
      throw conflict("Cannot assign work to pending approval agents");
    }
    if (assignee.status === "terminated") {
      throw conflict("Cannot assign work to terminated agents");
    }
  }

  async function assertAssignableUser(companyId: string, userId: string) {
    const membership = await db
      .select({ id: companyMemberships.id })
      .from(companyMemberships)
      .where(
        and(
          eq(companyMemberships.companyId, companyId),
          eq(companyMemberships.principalType, "user"),
          eq(companyMemberships.principalId, userId),
          eq(companyMemberships.status, "active"),
        ),
      )
      .then((rows) => rows[0] ?? null);
    if (!membership) {
      throw notFound("Assignee user not found");
    }
  }

  async function assertValidLabelIds(companyId: string, labelIds: string[], dbOrTx: any = db) {
    if (labelIds.length === 0) return;
    const existing = await dbOrTx
      .select({ id: labels.id })
      .from(labels)
      .where(and(eq(labels.companyId, companyId), inArray(labels.id, labelIds)));
    if (existing.length !== new Set(labelIds).size) {
      throw unprocessable("One or more labels are invalid for this company");
    }
  }

  async function syncTaskLabels(
    taskId: string,
    companyId: string,
    labelIds: string[],
    dbOrTx: any = db,
  ) {
    const deduped = [...new Set(labelIds)];
    await assertValidLabelIds(companyId, deduped, dbOrTx);
    await dbOrTx.delete(taskLabels).where(eq(taskLabels.taskId, taskId));
    if (deduped.length === 0) return;
    await dbOrTx.insert(taskLabels).values(
      deduped.map((labelId) => ({
        taskId,
        labelId,
        companyId,
      })),
    );
  }

  async function isTerminalOrMissingHeartbeatRun(runId: string) {
    const run = await db
      .select({ status: heartbeatRuns.status })
      .from(heartbeatRuns)
      .where(eq(heartbeatRuns.id, runId))
      .then((rows) => rows[0] ?? null);
    if (!run) return true;
    return TERMINAL_HEARTBEAT_RUN_STATUSES.has(run.status);
  }

  async function adoptStaleCheckoutRun(input: {
    taskId: string;
    actorAgentId: string;
    actorRunId: string;
    expectedCheckoutRunId: string;
  }) {
    const stale = await isTerminalOrMissingHeartbeatRun(input.expectedCheckoutRunId);
    if (!stale) return null;

    const now = new Date();
    const adopted = await db
      .update(tasks)
      .set({
        checkoutRunId: input.actorRunId,
        executionRunId: input.actorRunId,
        executionLockedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(tasks.id, input.taskId),
          eq(tasks.status, "in_progress"),
          eq(tasks.assigneeAgentId, input.actorAgentId),
          eq(tasks.checkoutRunId, input.expectedCheckoutRunId),
        ),
      )
      .returning({
        id: tasks.id,
        status: tasks.status,
        assigneeAgentId: tasks.assigneeAgentId,
        checkoutRunId: tasks.checkoutRunId,
        executionRunId: tasks.executionRunId,
      })
      .then((rows) => rows[0] ?? null);

    return adopted;
  }

  return {
    list: async (companyId: string, filters?: TaskFilters) => {
      const conditions = [eq(tasks.companyId, companyId)];
      const touchedByUserId = filters?.touchedByUserId?.trim() || undefined;
      const unreadForUserId = filters?.unreadForUserId?.trim() || undefined;
      const contextUserId = unreadForUserId ?? touchedByUserId;
      const rawSearch = filters?.q?.trim() ?? "";
      const hasSearch = rawSearch.length > 0;
      const escapedSearch = hasSearch ? escapeLikePattern(rawSearch) : "";
      const startsWithPattern = `${escapedSearch}%`;
      const containsPattern = `%${escapedSearch}%`;
      const titleStartsWithMatch = sql<boolean>`${tasks.title} ILIKE ${startsWithPattern} ESCAPE '\\'`;
      const titleContainsMatch = sql<boolean>`${tasks.title} ILIKE ${containsPattern} ESCAPE '\\'`;
      const identifierStartsWithMatch = sql<boolean>`${tasks.identifier} ILIKE ${startsWithPattern} ESCAPE '\\'`;
      const identifierContainsMatch = sql<boolean>`${tasks.identifier} ILIKE ${containsPattern} ESCAPE '\\'`;
      const descriptionContainsMatch = sql<boolean>`${tasks.description} ILIKE ${containsPattern} ESCAPE '\\'`;
      const commentContainsMatch = sql<boolean>`
        EXISTS (
          SELECT 1
          FROM ${taskComments}
          WHERE ${taskComments.taskId} = ${tasks.id}
            AND ${taskComments.companyId} = ${companyId}
            AND ${taskComments.body} ILIKE ${containsPattern} ESCAPE '\\'
        )
      `;
      if (filters?.status) {
        const statuses = filters.status.split(",").map((s) => s.trim());
        conditions.push(statuses.length === 1 ? eq(tasks.status, statuses[0]) : inArray(tasks.status, statuses));
      }
      if (filters?.assigneeAgentId) {
        conditions.push(eq(tasks.assigneeAgentId, filters.assigneeAgentId));
      }
      if (filters?.assigneeUserId) {
        conditions.push(eq(tasks.assigneeUserId, filters.assigneeUserId));
      }
      if (touchedByUserId) {
        conditions.push(touchedByUserCondition(companyId, touchedByUserId));
      }
      if (unreadForUserId) {
        conditions.push(unreadForUserCondition(companyId, unreadForUserId));
      }
      if (filters?.projectId) conditions.push(eq(tasks.projectId, filters.projectId));
      if (filters?.labelId) {
        const labeledTaskIds = await db
          .select({ taskId: taskLabels.taskId })
          .from(taskLabels)
          .where(and(eq(taskLabels.companyId, companyId), eq(taskLabels.labelId, filters.labelId)));
        if (labeledTaskIds.length === 0) return [];
        conditions.push(inArray(tasks.id, labeledTaskIds.map((row) => row.taskId)));
      }
      if (hasSearch) {
        conditions.push(
          or(
            titleContainsMatch,
            identifierContainsMatch,
            descriptionContainsMatch,
            commentContainsMatch,
          )!,
        );
      }
      conditions.push(isNull(tasks.hiddenAt));

      const priorityOrder = sql`CASE ${tasks.priority} WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END`;
      const searchOrder = sql<number>`
        CASE
          WHEN ${titleStartsWithMatch} THEN 0
          WHEN ${titleContainsMatch} THEN 1
          WHEN ${identifierStartsWithMatch} THEN 2
          WHEN ${identifierContainsMatch} THEN 3
          WHEN ${descriptionContainsMatch} THEN 4
          WHEN ${commentContainsMatch} THEN 5
          ELSE 6
        END
      `;
      const rows = await db
        .select()
        .from(tasks)
        .where(and(...conditions))
        .orderBy(hasSearch ? asc(searchOrder) : asc(priorityOrder), asc(priorityOrder), desc(tasks.updatedAt));
      const withLabels = await withTaskLabels(db, rows);
      const runMap = await activeRunMapForTasks(db, withLabels);
      const withRuns = withActiveRuns(withLabels, runMap);
      if (!contextUserId || withRuns.length === 0) {
        return withRuns;
      }

      const taskIds = withRuns.map((row) => row.id);
      const statsRows = await db
        .select({
          taskId: taskComments.taskId,
          myLastCommentAt: sql<Date | null>`
            MAX(CASE WHEN ${taskComments.authorUserId} = ${contextUserId} THEN ${taskComments.createdAt} END)
          `,
          lastExternalCommentAt: sql<Date | null>`
            MAX(
              CASE
                WHEN ${taskComments.authorUserId} IS NULL OR ${taskComments.authorUserId} <> ${contextUserId}
                THEN ${taskComments.createdAt}
              END
            )
          `,
        })
        .from(taskComments)
        .where(
          and(
            eq(taskComments.companyId, companyId),
            inArray(taskComments.taskId, taskIds),
          ),
        )
        .groupBy(taskComments.taskId);
      const readRows = await db
        .select({
          taskId: taskReadStates.taskId,
          myLastReadAt: taskReadStates.lastReadAt,
        })
        .from(taskReadStates)
        .where(
          and(
            eq(taskReadStates.companyId, companyId),
            eq(taskReadStates.userId, contextUserId),
            inArray(taskReadStates.taskId, taskIds),
          ),
        );
      const statsByTaskId = new Map(statsRows.map((row) => [row.taskId, row]));
      const readByTaskId = new Map(readRows.map((row) => [row.taskId, row.myLastReadAt]));

      return withRuns.map((row) => ({
        ...row,
        ...deriveTaskUserContext(row, contextUserId, {
          myLastCommentAt: statsByTaskId.get(row.id)?.myLastCommentAt ?? null,
          myLastReadAt: readByTaskId.get(row.id) ?? null,
          lastExternalCommentAt: statsByTaskId.get(row.id)?.lastExternalCommentAt ?? null,
        }),
      }));
    },

    countUnreadTouchedByUser: async (companyId: string, userId: string, status?: string) => {
      const conditions = [
        eq(tasks.companyId, companyId),
        isNull(tasks.hiddenAt),
        unreadForUserCondition(companyId, userId),
      ];
      if (status) {
        const statuses = status.split(",").map((s) => s.trim()).filter(Boolean);
        if (statuses.length === 1) {
          conditions.push(eq(tasks.status, statuses[0]));
        } else if (statuses.length > 1) {
          conditions.push(inArray(tasks.status, statuses));
        }
      }
      const [row] = await db
        .select({ count: sql<number>`count(*)` })
        .from(tasks)
        .where(and(...conditions));
      return Number(row?.count ?? 0);
    },

    markRead: async (companyId: string, taskId: string, userId: string, readAt: Date = new Date()) => {
      const now = new Date();
      const [row] = await db
        .insert(taskReadStates)
        .values({
          companyId,
          taskId,
          userId,
          lastReadAt: readAt,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [taskReadStates.companyId, taskReadStates.taskId, taskReadStates.userId],
          set: {
            lastReadAt: readAt,
            updatedAt: now,
          },
        })
        .returning();
      return row;
    },

    getById: async (id: string) => {
      const row = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, id))
        .then((rows) => rows[0] ?? null);
      if (!row) return null;
      const [enriched] = await withTaskLabels(db, [row]);
      return enriched;
    },

    getByIdentifier: async (identifier: string) => {
      const row = await db
        .select()
        .from(tasks)
        .where(eq(tasks.identifier, identifier.toUpperCase()))
        .then((rows) => rows[0] ?? null);
      if (!row) return null;
      const [enriched] = await withTaskLabels(db, [row]);
      return enriched;
    },

    create: async (
      companyId: string,
      data: Omit<typeof tasks.$inferInsert, "companyId"> & { labelIds?: string[] },
    ) => {
      const { labelIds: inputLabelIds, ...taskData } = data;
      if (data.assigneeAgentId && data.assigneeUserId) {
        throw unprocessable("Task can only have one assignee");
      }
      if (data.assigneeAgentId) {
        await assertAssignableAgent(companyId, data.assigneeAgentId);
      }
      if (data.assigneeUserId) {
        await assertAssignableUser(companyId, data.assigneeUserId);
      }
      if (data.status === "in_progress" && !data.assigneeAgentId && !data.assigneeUserId) {
        throw unprocessable("in_progress tasks require an assignee");
      }

      // Auto-inherit parent's projectId and goalId for subtasks
      if (data.parentId && (!data.projectId || !data.goalId)) {
        const parent = await db
          .select({ projectId: tasks.projectId, goalId: tasks.goalId })
          .from(tasks)
          .where(eq(tasks.id, data.parentId))
          .then((rows) => rows[0] ?? null);
        if (parent) {
          if (!data.projectId && parent.projectId) data.projectId = parent.projectId;
          if (!data.goalId && parent.goalId) data.goalId = parent.goalId;
        }
      }

      return db.transaction(async (tx) => {
        const [company] = await tx
          .update(companies)
          .set({ taskCounter: sql`${companies.taskCounter} + 1` })
          .where(eq(companies.id, companyId))
          .returning({ taskCounter: companies.taskCounter, taskPrefix: companies.taskPrefix });

        const taskNumber = company.taskCounter;
        const identifier = `${company.taskPrefix}-${taskNumber}`;

        const values = { ...taskData, companyId, taskNumber, identifier } as typeof tasks.$inferInsert;
        if (values.status === "in_progress" && !values.startedAt) {
          values.startedAt = new Date();
        }
        if (values.status === "done") {
          values.completedAt = new Date();
        }
        if (values.status === "cancelled") {
          values.cancelledAt = new Date();
        }

        const [task] = await tx.insert(tasks).values(values).returning();
        if (inputLabelIds) {
          await syncTaskLabels(task.id, companyId, inputLabelIds, tx);
        }
        const [enriched] = await withTaskLabels(tx, [task]);
        return enriched;
      });
    },

    update: async (id: string, data: Partial<typeof tasks.$inferInsert> & { labelIds?: string[] }) => {
      const existing = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, id))
        .then((rows) => rows[0] ?? null);
      if (!existing) return null;

      const { labelIds: nextLabelIds, ...taskData } = data;

      if (taskData.status) {
        assertTransition(existing.status, taskData.status);
      }

      const patch: Partial<typeof tasks.$inferInsert> = {
        ...taskData,
        updatedAt: new Date(),
      };

      const nextAssigneeAgentId =
        taskData.assigneeAgentId !== undefined ? taskData.assigneeAgentId : existing.assigneeAgentId;
      const nextAssigneeUserId =
        taskData.assigneeUserId !== undefined ? taskData.assigneeUserId : existing.assigneeUserId;

      if (nextAssigneeAgentId && nextAssigneeUserId) {
        throw unprocessable("Task can only have one assignee");
      }
      if (patch.status === "in_progress" && !nextAssigneeAgentId && !nextAssigneeUserId) {
        throw unprocessable("in_progress tasks require an assignee");
      }
      // Block transition to in_progress if there are unresolved blockers
      if (
        taskData.status === "in_progress" &&
        existing.status !== "in_progress"
      ) {
        const blockers = await db
          .select({ status: tasks.status })
          .from(taskDependencies)
          .innerJoin(tasks, eq(taskDependencies.blockedByTaskId, tasks.id))
          .where(eq(taskDependencies.taskId, id));
        if (blockers.some((b) => b.status !== "done" && b.status !== "cancelled")) {
          throw conflict("Cannot start task: it has unresolved blocking dependencies");
        }
      }
      if (taskData.assigneeAgentId) {
        await assertAssignableAgent(existing.companyId, taskData.assigneeAgentId);
      }
      if (taskData.assigneeUserId) {
        await assertAssignableUser(existing.companyId, taskData.assigneeUserId);
      }

      applyStatusSideEffects(taskData.status, patch);
      if (taskData.status && taskData.status !== "done") {
        patch.completedAt = null;
      }
      if (taskData.status && taskData.status !== "cancelled") {
        patch.cancelledAt = null;
      }
      if (taskData.status && taskData.status !== "in_progress") {
        patch.checkoutRunId = null;
      }
      if (
        (taskData.assigneeAgentId !== undefined && taskData.assigneeAgentId !== existing.assigneeAgentId) ||
        (taskData.assigneeUserId !== undefined && taskData.assigneeUserId !== existing.assigneeUserId)
      ) {
        patch.checkoutRunId = null;
      }

      return db.transaction(async (tx) => {
        const updated = await tx
          .update(tasks)
          .set(patch)
          .where(eq(tasks.id, id))
          .returning()
          .then((rows) => rows[0] ?? null);
        if (!updated) return null;
        if (nextLabelIds !== undefined) {
          await syncTaskLabels(updated.id, existing.companyId, nextLabelIds, tx);
        }
        const [enriched] = await withTaskLabels(tx, [updated]);
        return enriched;
      });
    },

    remove: (id: string) =>
      db.transaction(async (tx) => {
        const attachmentAssetIds = await tx
          .select({ assetId: taskAttachments.assetId })
          .from(taskAttachments)
          .where(eq(taskAttachments.taskId, id));

        const removedTask = await tx
          .delete(tasks)
          .where(eq(tasks.id, id))
          .returning()
          .then((rows) => rows[0] ?? null);

        if (removedTask && attachmentAssetIds.length > 0) {
          await tx
            .delete(assets)
            .where(inArray(assets.id, attachmentAssetIds.map((row) => row.assetId)));
        }

        if (!removedTask) return null;
        const [enriched] = await withTaskLabels(tx, [removedTask]);
        return enriched;
      }),

    checkout: async (id: string, agentId: string, expectedStatuses: string[], checkoutRunId: string | null) => {
      const taskCompany = await db
        .select({ companyId: tasks.companyId })
        .from(tasks)
        .where(eq(tasks.id, id))
        .then((rows) => rows[0] ?? null);
      if (!taskCompany) throw notFound("Task not found");
      await assertAssignableAgent(taskCompany.companyId, agentId);

      // Block checkout if there are unresolved blockers
      const blockers = await db
        .select({ status: tasks.status })
        .from(taskDependencies)
        .innerJoin(tasks, eq(taskDependencies.blockedByTaskId, tasks.id))
        .where(eq(taskDependencies.taskId, id));
      if (blockers.some((b) => b.status !== "done" && b.status !== "cancelled")) {
        throw conflict("Cannot checkout task: it has unresolved blocking dependencies");
      }

      const now = new Date();
      const sameRunAssigneeCondition = checkoutRunId
        ? and(
          eq(tasks.assigneeAgentId, agentId),
          or(isNull(tasks.checkoutRunId), eq(tasks.checkoutRunId, checkoutRunId)),
        )
        : and(eq(tasks.assigneeAgentId, agentId), isNull(tasks.checkoutRunId));
      const executionLockCondition = checkoutRunId
        ? or(isNull(tasks.executionRunId), eq(tasks.executionRunId, checkoutRunId))
        : isNull(tasks.executionRunId);
      const updated = await db
        .update(tasks)
        .set({
          assigneeAgentId: agentId,
          assigneeUserId: null,
          checkoutRunId,
          executionRunId: checkoutRunId,
          status: "in_progress",
          startedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(tasks.id, id),
            inArray(tasks.status, expectedStatuses),
            or(isNull(tasks.assigneeAgentId), sameRunAssigneeCondition),
            executionLockCondition,
          ),
        )
        .returning()
        .then((rows) => rows[0] ?? null);

      if (updated) {
        const [enriched] = await withTaskLabels(db, [updated]);
        return enriched;
      }

      const current = await db
        .select({
          id: tasks.id,
          status: tasks.status,
          assigneeAgentId: tasks.assigneeAgentId,
          checkoutRunId: tasks.checkoutRunId,
          executionRunId: tasks.executionRunId,
        })
        .from(tasks)
        .where(eq(tasks.id, id))
        .then((rows) => rows[0] ?? null);

      if (!current) throw notFound("Task not found");

      if (
        current.assigneeAgentId === agentId &&
        current.status === "in_progress" &&
        current.checkoutRunId == null &&
        (current.executionRunId == null || current.executionRunId === checkoutRunId) &&
        checkoutRunId
      ) {
        const adopted = await db
          .update(tasks)
          .set({
            checkoutRunId,
            executionRunId: checkoutRunId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(tasks.id, id),
              eq(tasks.status, "in_progress"),
              eq(tasks.assigneeAgentId, agentId),
              isNull(tasks.checkoutRunId),
              or(isNull(tasks.executionRunId), eq(tasks.executionRunId, checkoutRunId)),
            ),
          )
          .returning()
          .then((rows) => rows[0] ?? null);
        if (adopted) return adopted;
      }

      if (
        checkoutRunId &&
        current.assigneeAgentId === agentId &&
        current.status === "in_progress" &&
        current.checkoutRunId &&
        current.checkoutRunId !== checkoutRunId
      ) {
        const adopted = await adoptStaleCheckoutRun({
          taskId: id,
          actorAgentId: agentId,
          actorRunId: checkoutRunId,
          expectedCheckoutRunId: current.checkoutRunId,
        });
        if (adopted) {
          const row = await db.select().from(tasks).where(eq(tasks.id, id)).then((rows) => rows[0]!);
          const [enriched] = await withTaskLabels(db, [row]);
          return enriched;
        }
      }

      // If this run already owns it and it's in_progress, return it (no self-409)
      if (
        current.assigneeAgentId === agentId &&
        current.status === "in_progress" &&
        sameRunLock(current.checkoutRunId, checkoutRunId)
      ) {
        const row = await db.select().from(tasks).where(eq(tasks.id, id)).then((rows) => rows[0]!);
        const [enriched] = await withTaskLabels(db, [row]);
        return enriched;
      }

      throw conflict("Task checkout conflict", {
        taskId: current.id,
        status: current.status,
        assigneeAgentId: current.assigneeAgentId,
        checkoutRunId: current.checkoutRunId,
        executionRunId: current.executionRunId,
      });
    },

    assertCheckoutOwner: async (id: string, actorAgentId: string, actorRunId: string | null) => {
      const current = await db
        .select({
          id: tasks.id,
          status: tasks.status,
          assigneeAgentId: tasks.assigneeAgentId,
          checkoutRunId: tasks.checkoutRunId,
        })
        .from(tasks)
        .where(eq(tasks.id, id))
        .then((rows) => rows[0] ?? null);

      if (!current) throw notFound("Task not found");

      if (
        current.status === "in_progress" &&
        current.assigneeAgentId === actorAgentId &&
        sameRunLock(current.checkoutRunId, actorRunId)
      ) {
        return { ...current, adoptedFromRunId: null as string | null };
      }

      if (
        actorRunId &&
        current.status === "in_progress" &&
        current.assigneeAgentId === actorAgentId &&
        current.checkoutRunId &&
        current.checkoutRunId !== actorRunId
      ) {
        const adopted = await adoptStaleCheckoutRun({
          taskId: id,
          actorAgentId,
          actorRunId,
          expectedCheckoutRunId: current.checkoutRunId,
        });

        if (adopted) {
          return {
            ...adopted,
            adoptedFromRunId: current.checkoutRunId,
          };
        }
      }

      throw conflict("Task run ownership conflict", {
        taskId: current.id,
        status: current.status,
        assigneeAgentId: current.assigneeAgentId,
        checkoutRunId: current.checkoutRunId,
        actorAgentId,
        actorRunId,
      });
    },

    release: async (id: string, actorAgentId?: string, actorRunId?: string | null) => {
      const existing = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, id))
        .then((rows) => rows[0] ?? null);

      if (!existing) return null;
      if (actorAgentId && existing.assigneeAgentId && existing.assigneeAgentId !== actorAgentId) {
        throw conflict("Only assignee can release task");
      }
      if (
        actorAgentId &&
        existing.status === "in_progress" &&
        existing.assigneeAgentId === actorAgentId &&
        existing.checkoutRunId &&
        !sameRunLock(existing.checkoutRunId, actorRunId ?? null)
      ) {
        throw conflict("Only checkout run can release task", {
          taskId: existing.id,
          assigneeAgentId: existing.assigneeAgentId,
          checkoutRunId: existing.checkoutRunId,
          actorRunId: actorRunId ?? null,
        });
      }

      const updated = await db
        .update(tasks)
        .set({
          status: "todo",
          assigneeAgentId: null,
          checkoutRunId: null,
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, id))
        .returning()
        .then((rows) => rows[0] ?? null);
      if (!updated) return null;
      const [enriched] = await withTaskLabels(db, [updated]);
      return enriched;
    },

    listLabels: (companyId: string) =>
      db.select().from(labels).where(eq(labels.companyId, companyId)).orderBy(asc(labels.name), asc(labels.id)),

    getLabelById: (id: string) =>
      db
        .select()
        .from(labels)
        .where(eq(labels.id, id))
        .then((rows) => rows[0] ?? null),

    createLabel: async (companyId: string, data: Pick<typeof labels.$inferInsert, "name" | "color">) => {
      const [created] = await db
        .insert(labels)
        .values({
          companyId,
          name: data.name.trim(),
          color: data.color,
        })
        .returning();
      return created;
    },

    deleteLabel: async (id: string) =>
      db
        .delete(labels)
        .where(eq(labels.id, id))
        .returning()
        .then((rows) => rows[0] ?? null),

    listComments: (taskId: string) =>
      db
        .select()
        .from(taskComments)
        .where(eq(taskComments.taskId, taskId))
        .orderBy(desc(taskComments.createdAt)),

    getComment: (commentId: string) =>
      db
        .select()
        .from(taskComments)
        .where(eq(taskComments.id, commentId))
        .then((rows) => rows[0] ?? null),

    addComment: async (taskId: string, body: string, actor: { agentId?: string; userId?: string }) => {
      const task = await db
        .select({ companyId: tasks.companyId })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .then((rows) => rows[0] ?? null);

      if (!task) throw notFound("Task not found");

      const [comment] = await db
        .insert(taskComments)
        .values({
          companyId: task.companyId,
          taskId,
          authorAgentId: actor.agentId ?? null,
          authorUserId: actor.userId ?? null,
          body,
        })
        .returning();

      // Update task's updatedAt so comment activity is reflected in recency sorting
      await db
        .update(tasks)
        .set({ updatedAt: new Date() })
        .where(eq(tasks.id, taskId));

      return comment;
    },

    createAttachment: async (input: {
      taskId: string;
      taskCommentId?: string | null;
      provider: string;
      objectKey: string;
      contentType: string;
      byteSize: number;
      sha256: string;
      originalFilename?: string | null;
      createdByAgentId?: string | null;
      createdByUserId?: string | null;
    }) => {
      const task = await db
        .select({ id: tasks.id, companyId: tasks.companyId })
        .from(tasks)
        .where(eq(tasks.id, input.taskId))
        .then((rows) => rows[0] ?? null);
      if (!task) throw notFound("Task not found");

      if (input.taskCommentId) {
        const comment = await db
          .select({ id: taskComments.id, companyId: taskComments.companyId, taskId: taskComments.taskId })
          .from(taskComments)
          .where(eq(taskComments.id, input.taskCommentId))
          .then((rows) => rows[0] ?? null);
        if (!comment) throw notFound("Task comment not found");
        if (comment.companyId !== task.companyId || comment.taskId !== task.id) {
          throw unprocessable("Attachment comment must belong to same task and company");
        }
      }

      return db.transaction(async (tx) => {
        const [asset] = await tx
          .insert(assets)
          .values({
            companyId: task.companyId,
            provider: input.provider,
            objectKey: input.objectKey,
            contentType: input.contentType,
            byteSize: input.byteSize,
            sha256: input.sha256,
            originalFilename: input.originalFilename ?? null,
            createdByAgentId: input.createdByAgentId ?? null,
            createdByUserId: input.createdByUserId ?? null,
          })
          .returning();

        const [attachment] = await tx
          .insert(taskAttachments)
          .values({
            companyId: task.companyId,
            taskId: task.id,
            assetId: asset.id,
            taskCommentId: input.taskCommentId ?? null,
          })
          .returning();

        return {
          id: attachment.id,
          companyId: attachment.companyId,
          taskId: attachment.taskId,
          taskCommentId: attachment.taskCommentId,
          assetId: attachment.assetId,
          provider: asset.provider,
          objectKey: asset.objectKey,
          contentType: asset.contentType,
          byteSize: asset.byteSize,
          sha256: asset.sha256,
          originalFilename: asset.originalFilename,
          createdByAgentId: asset.createdByAgentId,
          createdByUserId: asset.createdByUserId,
          createdAt: attachment.createdAt,
          updatedAt: attachment.updatedAt,
        };
      });
    },

    listAttachments: async (taskId: string) =>
      db
        .select({
          id: taskAttachments.id,
          companyId: taskAttachments.companyId,
          taskId: taskAttachments.taskId,
          taskCommentId: taskAttachments.taskCommentId,
          assetId: taskAttachments.assetId,
          provider: assets.provider,
          objectKey: assets.objectKey,
          contentType: assets.contentType,
          byteSize: assets.byteSize,
          sha256: assets.sha256,
          originalFilename: assets.originalFilename,
          createdByAgentId: assets.createdByAgentId,
          createdByUserId: assets.createdByUserId,
          createdAt: taskAttachments.createdAt,
          updatedAt: taskAttachments.updatedAt,
        })
        .from(taskAttachments)
        .innerJoin(assets, eq(taskAttachments.assetId, assets.id))
        .where(eq(taskAttachments.taskId, taskId))
        .orderBy(desc(taskAttachments.createdAt)),

    getAttachmentById: async (id: string) =>
      db
        .select({
          id: taskAttachments.id,
          companyId: taskAttachments.companyId,
          taskId: taskAttachments.taskId,
          taskCommentId: taskAttachments.taskCommentId,
          assetId: taskAttachments.assetId,
          provider: assets.provider,
          objectKey: assets.objectKey,
          contentType: assets.contentType,
          byteSize: assets.byteSize,
          sha256: assets.sha256,
          originalFilename: assets.originalFilename,
          createdByAgentId: assets.createdByAgentId,
          createdByUserId: assets.createdByUserId,
          createdAt: taskAttachments.createdAt,
          updatedAt: taskAttachments.updatedAt,
        })
        .from(taskAttachments)
        .innerJoin(assets, eq(taskAttachments.assetId, assets.id))
        .where(eq(taskAttachments.id, id))
        .then((rows) => rows[0] ?? null),

    removeAttachment: async (id: string) =>
      db.transaction(async (tx) => {
        const existing = await tx
          .select({
            id: taskAttachments.id,
            companyId: taskAttachments.companyId,
            taskId: taskAttachments.taskId,
            taskCommentId: taskAttachments.taskCommentId,
            assetId: taskAttachments.assetId,
            provider: assets.provider,
            objectKey: assets.objectKey,
            contentType: assets.contentType,
            byteSize: assets.byteSize,
            sha256: assets.sha256,
            originalFilename: assets.originalFilename,
            createdByAgentId: assets.createdByAgentId,
            createdByUserId: assets.createdByUserId,
            createdAt: taskAttachments.createdAt,
            updatedAt: taskAttachments.updatedAt,
          })
          .from(taskAttachments)
          .innerJoin(assets, eq(taskAttachments.assetId, assets.id))
          .where(eq(taskAttachments.id, id))
          .then((rows) => rows[0] ?? null);
        if (!existing) return null;

        await tx.delete(taskAttachments).where(eq(taskAttachments.id, id));
        await tx.delete(assets).where(eq(assets.id, existing.assetId));
        return existing;
      }),

    findMentionedAgents: async (companyId: string, body: string) => {
      const re = /\B@([^\s@,!?.]+)/g;
      const tokens = new Set<string>();
      let m: RegExpExecArray | null;
      while ((m = re.exec(body)) !== null) tokens.add(m[1].toLowerCase());
      if (tokens.size === 0) return [];
      const rows = await db.select({ id: agents.id, name: agents.name })
        .from(agents).where(eq(agents.companyId, companyId));
      return rows.filter(a => tokens.has(a.name.toLowerCase())).map(a => a.id);
    },

    findMentionedProjectIds: async (taskId: string) => {
      const task = await db
        .select({
          companyId: tasks.companyId,
          title: tasks.title,
          description: tasks.description,
        })
        .from(tasks)
        .where(eq(tasks.id, taskId))
        .then((rows) => rows[0] ?? null);
      if (!task) return [];

      const comments = await db
        .select({ body: taskComments.body })
        .from(taskComments)
        .where(eq(taskComments.taskId, taskId));

      const mentionedIds = new Set<string>();
      for (const source of [
        task.title,
        task.description ?? "",
        ...comments.map((comment) => comment.body),
      ]) {
        for (const projectId of extractProjectMentionIds(source)) {
          mentionedIds.add(projectId);
        }
      }
      if (mentionedIds.size === 0) return [];

      const rows = await db
        .select({ id: projects.id })
        .from(projects)
        .where(
          and(
            eq(projects.companyId, task.companyId),
            inArray(projects.id, [...mentionedIds]),
          ),
        );
      const valid = new Set(rows.map((row) => row.id));
      return [...mentionedIds].filter((projectId) => valid.has(projectId));
    },

    getAncestors: async (taskId: string) => {
      const raw: Array<{
        id: string; identifier: string | null; title: string; description: string | null;
        status: string; priority: string;
        assigneeAgentId: string | null; projectId: string | null; goalId: string | null;
      }> = [];
      const visited = new Set<string>([taskId]);
      const start = await db.select().from(tasks).where(eq(tasks.id, taskId)).then(r => r[0] ?? null);
      let currentId = start?.parentId ?? null;
      while (currentId && !visited.has(currentId) && raw.length < 50) {
        visited.add(currentId);
        const parent = await db.select({
          id: tasks.id, identifier: tasks.identifier, title: tasks.title, description: tasks.description,
          status: tasks.status, priority: tasks.priority,
          assigneeAgentId: tasks.assigneeAgentId, projectId: tasks.projectId,
          goalId: tasks.goalId, parentId: tasks.parentId,
        }).from(tasks).where(eq(tasks.id, currentId)).then(r => r[0] ?? null);
        if (!parent) break;
        raw.push({
          id: parent.id, identifier: parent.identifier ?? null, title: parent.title, description: parent.description ?? null,
          status: parent.status, priority: parent.priority,
          assigneeAgentId: parent.assigneeAgentId ?? null,
          projectId: parent.projectId ?? null, goalId: parent.goalId ?? null,
        });
        currentId = parent.parentId ?? null;
      }

      // Batch-fetch referenced projects and goals
      const projectIds = [...new Set(raw.map(a => a.projectId).filter((id): id is string => id != null))];
      const goalIds = [...new Set(raw.map(a => a.goalId).filter((id): id is string => id != null))];

      const projectMap = new Map<string, {
        id: string;
        name: string;
        description: string | null;
        status: string;
        goalId: string | null;
        workspaces: Array<{
          id: string;
          companyId: string;
          projectId: string;
          name: string;
          cwd: string | null;
          repoUrl: string | null;
          repoRef: string | null;
          metadata: Record<string, unknown> | null;
          isPrimary: boolean;
          createdAt: Date;
          updatedAt: Date;
        }>;
        primaryWorkspace: {
          id: string;
          companyId: string;
          projectId: string;
          name: string;
          cwd: string | null;
          repoUrl: string | null;
          repoRef: string | null;
          metadata: Record<string, unknown> | null;
          isPrimary: boolean;
          createdAt: Date;
          updatedAt: Date;
        } | null;
      }>();
      const goalMap = new Map<string, { id: string; title: string; description: string | null; level: string; status: string }>();

      if (projectIds.length > 0) {
        const workspaceRows = await db
          .select()
          .from(projectWorkspaces)
          .where(inArray(projectWorkspaces.projectId, projectIds))
          .orderBy(desc(projectWorkspaces.isPrimary), asc(projectWorkspaces.createdAt), asc(projectWorkspaces.id));
        const workspaceMap = new Map<string, Array<(typeof workspaceRows)[number]>>();
        for (const workspace of workspaceRows) {
          const existing = workspaceMap.get(workspace.projectId);
          if (existing) existing.push(workspace);
          else workspaceMap.set(workspace.projectId, [workspace]);
        }

        const rows = await db.select({
          id: projects.id, name: projects.name, description: projects.description,
          status: projects.status, goalId: projects.goalId,
        }).from(projects).where(inArray(projects.id, projectIds));
        for (const r of rows) {
          const projectWorkspaceRows = workspaceMap.get(r.id) ?? [];
          const workspaces = projectWorkspaceRows.map((workspace) => ({
            id: workspace.id,
            companyId: workspace.companyId,
            projectId: workspace.projectId,
            name: workspace.name,
            cwd: workspace.cwd,
            repoUrl: workspace.repoUrl ?? null,
            repoRef: workspace.repoRef ?? null,
            metadata: (workspace.metadata as Record<string, unknown> | null) ?? null,
            isPrimary: workspace.isPrimary,
            createdAt: workspace.createdAt,
            updatedAt: workspace.updatedAt,
          }));
          const primaryWorkspace = workspaces.find((workspace) => workspace.isPrimary) ?? workspaces[0] ?? null;
          projectMap.set(r.id, {
            ...r,
            workspaces,
            primaryWorkspace,
          });
          // Also collect goalIds from projects
          if (r.goalId && !goalIds.includes(r.goalId)) goalIds.push(r.goalId);
        }
      }

      if (goalIds.length > 0) {
        const rows = await db.select({
          id: goals.id, title: goals.title, description: goals.description,
          level: goals.level, status: goals.status,
        }).from(goals).where(inArray(goals.id, goalIds));
        for (const r of rows) goalMap.set(r.id, r);
      }

      return raw.map(a => ({
        ...a,
        project: a.projectId ? projectMap.get(a.projectId) ?? null : null,
        goal: a.goalId ? goalMap.get(a.goalId) ?? null : null,
      }));
    },

    // -----------------------------------------------------------------------
    // Dependency graph (blockedBy)
    // -----------------------------------------------------------------------

    listDependencies: async (taskId: string) => {
      return db
        .select({
          blockedByTaskId: taskDependencies.blockedByTaskId,
          identifier: tasks.identifier,
          title: tasks.title,
          status: tasks.status,
        })
        .from(taskDependencies)
        .innerJoin(tasks, eq(taskDependencies.blockedByTaskId, tasks.id))
        .where(eq(taskDependencies.taskId, taskId))
        .orderBy(asc(tasks.identifier), asc(tasks.id));
    },

    listDependents: async (taskId: string) => {
      return db
        .select({
          taskId: taskDependencies.taskId,
          identifier: tasks.identifier,
          title: tasks.title,
          status: tasks.status,
        })
        .from(taskDependencies)
        .innerJoin(tasks, eq(taskDependencies.taskId, tasks.id))
        .where(eq(taskDependencies.blockedByTaskId, taskId))
        .orderBy(asc(tasks.identifier), asc(tasks.id));
    },

    addDependency: async (taskId: string, blockedByTaskId: string) => {
      if (taskId === blockedByTaskId) {
        throw unprocessable("A task cannot block itself");
      }

      const [task, blocker] = await Promise.all([
        db.select({ id: tasks.id, companyId: tasks.companyId }).from(tasks).where(eq(tasks.id, taskId)).then((r) => r[0] ?? null),
        db.select({ id: tasks.id, companyId: tasks.companyId }).from(tasks).where(eq(tasks.id, blockedByTaskId)).then((r) => r[0] ?? null),
      ]);
      if (!task) throw notFound("Task not found");
      if (!blocker) throw notFound("Blocker task not found");
      if (task.companyId !== blocker.companyId) {
        throw unprocessable("Both tasks must belong to the same company");
      }

      // Cycle detection: check if blockedByTaskId is already (transitively) blocked by taskId
      const wouldCycle = await detectCycle(db, taskId, blockedByTaskId);
      if (wouldCycle) {
        throw unprocessable("Adding this dependency would create a circular dependency");
      }

      await db
        .insert(taskDependencies)
        .values({ taskId, blockedByTaskId, companyId: task.companyId })
        .onConflictDoNothing();

      return { taskId, blockedByTaskId };
    },

    removeDependency: async (taskId: string, blockedByTaskId: string) => {
      const deleted = await db
        .delete(taskDependencies)
        .where(
          and(
            eq(taskDependencies.taskId, taskId),
            eq(taskDependencies.blockedByTaskId, blockedByTaskId),
          ),
        )
        .returning();
      return deleted.length > 0;
    },

    hasUnresolvedBlockers: async (taskId: string) => {
      const blockers = await db
        .select({ status: tasks.status })
        .from(taskDependencies)
        .innerJoin(tasks, eq(taskDependencies.blockedByTaskId, tasks.id))
        .where(eq(taskDependencies.taskId, taskId));
      return blockers.some((b) => b.status !== "done" && b.status !== "cancelled");
    },

    /**
     * Returns agent wake targets when a task completes (status → done).
     * 1. Dependent tasks whose all blockers are now resolved → wake their assignee agents
     * 2. Parent task → wake its assignee agent with subtask_completed reason
     */
    getCompletionWakeTargets: async (completedTaskId: string) => {
      const completedTask = await db
        .select()
        .from(tasks)
        .where(eq(tasks.id, completedTaskId))
        .then((rows) => rows[0] ?? null);
      if (!completedTask) return [];

      const targets: Array<{
        agentId: string;
        reason: string;
        taskId: string;
        payload: Record<string, unknown>;
      }> = [];

      // 1. Find dependent tasks that are now unblocked
      const dependents = await db
        .select({
          taskId: taskDependencies.taskId,
          assigneeAgentId: tasks.assigneeAgentId,
          status: tasks.status,
          title: tasks.title,
        })
        .from(taskDependencies)
        .innerJoin(tasks, eq(taskDependencies.taskId, tasks.id))
        .where(eq(taskDependencies.blockedByTaskId, completedTaskId));

      for (const dep of dependents) {
        if (!dep.assigneeAgentId) continue;
        if (dep.status === "done" || dep.status === "cancelled") continue;

        // Check if ALL blockers of this dependent are now resolved
        const remainingBlockers = await db
          .select({ status: tasks.status })
          .from(taskDependencies)
          .innerJoin(tasks, eq(taskDependencies.blockedByTaskId, tasks.id))
          .where(eq(taskDependencies.taskId, dep.taskId));
        const hasUnresolved = remainingBlockers.some(
          (b) => b.status !== "done" && b.status !== "cancelled",
        );
        if (!hasUnresolved) {
          targets.push({
            agentId: dep.assigneeAgentId,
            reason: "dependency_resolved",
            taskId: dep.taskId,
            payload: {
              taskId: dep.taskId,
              resolvedBlockerTaskId: completedTaskId,
              resolvedBlockerTitle: completedTask.title,
            },
          });
        }
      }

      // 2. Notify parent task's agent
      if (completedTask.parentId) {
        const parent = await db
          .select({
            id: tasks.id,
            assigneeAgentId: tasks.assigneeAgentId,
            status: tasks.status,
          })
          .from(tasks)
          .where(eq(tasks.id, completedTask.parentId))
          .then((rows) => rows[0] ?? null);

        if (parent?.assigneeAgentId && parent.status !== "done" && parent.status !== "cancelled") {
          targets.push({
            agentId: parent.assigneeAgentId,
            reason: "subtask_completed",
            taskId: parent.id,
            payload: {
              taskId: parent.id,
              completedSubtaskId: completedTaskId,
              completedSubtaskTitle: completedTask.title,
            },
          });
        }
      }

      return targets;
    },

    staleCount: async (companyId: string, minutes = 60) => {
      const cutoff = new Date(Date.now() - minutes * 60 * 1000);
      const result = await db
        .select({ count: sql<number>`count(*)` })
        .from(tasks)
        .where(
          and(
            eq(tasks.companyId, companyId),
            inArray(tasks.status, ["in_progress", "todo"]),
            isNull(tasks.hiddenAt),
            sql`${tasks.updatedAt} < ${cutoff.toISOString()}`,
          ),
        )
        .then((rows) => rows[0]);

      return Number(result?.count ?? 0);
    },
  };
}

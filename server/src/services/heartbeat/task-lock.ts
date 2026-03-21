import { eq, and, asc, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, agentWakeupRequests, heartbeatRuns, tasks } from "@arkvo/db";
import { publishLiveEvent } from "../live-events.js";
import { parseObject } from "../../adapters/utils.js";
import {
  readNonEmptyString,
  normalizeAgentNameKey,
  enrichWakeContextSnapshot,
  DEFERRED_WAKE_CONTEXT_KEY,
} from "./types.js";
import { resolveSessionBeforeForWakeup } from "./workspace.js";
import type { WakeupOptions } from "./types.js";

export async function releaseTaskExecutionAndPromote(
  db: Db,
  run: typeof heartbeatRuns.$inferSelect,
  startNextQueuedRunForAgentFn: (agentId: string) => Promise<unknown>,
): Promise<void> {
  const promotedRun = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select id from tasks where company_id = ${run.companyId} and execution_run_id = ${run.id} for update`,
    );

    const task = await tx
      .select({ id: tasks.id, companyId: tasks.companyId })
      .from(tasks)
      .where(and(eq(tasks.companyId, run.companyId), eq(tasks.executionRunId, run.id)))
      .then((rows) => rows[0] ?? null);

    if (!task) return;

    await tx
      .update(tasks)
      .set({
        executionRunId: null,
        executionAgentNameKey: null,
        executionLockedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(tasks.id, task.id));

    while (true) {
      const deferred = await tx
        .select()
        .from(agentWakeupRequests)
        .where(
          and(
            eq(agentWakeupRequests.companyId, task.companyId),
            eq(agentWakeupRequests.status, "deferred_task_execution"),
            sql`${agentWakeupRequests.payload} ->> 'taskId' = ${task.id}`,
          ),
        )
        .orderBy(asc(agentWakeupRequests.requestedAt))
        .limit(1)
        .then((rows) => rows[0] ?? null);

      if (!deferred) return null;

      const deferredAgent = await tx
        .select()
        .from(agents)
        .where(eq(agents.id, deferred.agentId))
        .then((rows) => rows[0] ?? null);

      if (
        !deferredAgent ||
        deferredAgent.companyId !== task.companyId ||
        deferredAgent.status === "paused" ||
        deferredAgent.status === "terminated" ||
        deferredAgent.status === "pending_approval"
      ) {
        await tx
          .update(agentWakeupRequests)
          .set({
            status: "failed",
            finishedAt: new Date(),
            error: "Deferred wake could not be promoted: agent is not invokable",
            updatedAt: new Date(),
          })
          .where(eq(agentWakeupRequests.id, deferred.id));
        continue;
      }

      const deferredPayload = parseObject(deferred.payload);
      const deferredContextSeed = parseObject(deferredPayload[DEFERRED_WAKE_CONTEXT_KEY]);
      const promotedContextSeed: Record<string, unknown> = { ...deferredContextSeed };
      const promotedReason = readNonEmptyString(deferred.reason) ?? "task_execution_promoted";
      const promotedSource =
        (readNonEmptyString(deferred.source) as WakeupOptions["source"]) ?? "automation";
      const promotedTriggerDetail =
        (readNonEmptyString(deferred.triggerDetail) as WakeupOptions["triggerDetail"]) ?? null;
      const promotedPayload = deferredPayload;
      delete promotedPayload[DEFERRED_WAKE_CONTEXT_KEY];

      const { contextSnapshot: promotedContextSnapshot, taskKey: promotedTaskKey } =
        enrichWakeContextSnapshot({
          contextSnapshot: promotedContextSeed,
          reason: promotedReason,
          source: promotedSource,
          triggerDetail: promotedTriggerDetail,
          payload: promotedPayload,
        });

      const sessionBefore = await resolveSessionBeforeForWakeup(db, deferredAgent, promotedTaskKey);
      const now = new Date();
      const newRun = await tx
        .insert(heartbeatRuns)
        .values({
          companyId: deferredAgent.companyId,
          agentId: deferredAgent.id,
          invocationSource: promotedSource,
          triggerDetail: promotedTriggerDetail,
          status: "queued",
          wakeupRequestId: deferred.id,
          contextSnapshot: promotedContextSnapshot,
          sessionIdBefore: sessionBefore,
        })
        .returning()
        .then((rows) => rows[0]);

      await tx
        .update(agentWakeupRequests)
        .set({
          status: "queued",
          reason: "task_execution_promoted",
          runId: newRun.id,
          claimedAt: null,
          finishedAt: null,
          error: null,
          updatedAt: now,
        })
        .where(eq(agentWakeupRequests.id, deferred.id));

      await tx
        .update(tasks)
        .set({
          executionRunId: newRun.id,
          executionAgentNameKey: normalizeAgentNameKey(deferredAgent.name),
          executionLockedAt: now,
          updatedAt: now,
        })
        .where(eq(tasks.id, task.id));

      return newRun;
    }
  });

  if (!promotedRun) return;

  publishLiveEvent({
    companyId: promotedRun.companyId,
    type: "heartbeat.run.queued",
    payload: {
      runId: promotedRun.id,
      agentId: promotedRun.agentId,
      invocationSource: promotedRun.invocationSource,
      triggerDetail: promotedRun.triggerDetail,
      wakeupRequestId: promotedRun.wakeupRequestId,
    },
  });

  await startNextQueuedRunForAgentFn(promotedRun.agentId);
}

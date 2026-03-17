import { eq, and, desc, inArray, asc, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, agentWakeupRequests, heartbeatRuns, tasks } from "@arkvo/db";
import { publishLiveEvent } from "../live-events.js";
import { conflict, notFound } from "../../errors.js";
import { parseObject } from "../../adapters/utils.js";
import {
  readNonEmptyString,
  normalizeAgentNameKey,
  deriveTaskKey,
  enrichWakeContextSnapshot,
  mergeCoalescedContextSnapshot,
  runTaskKey,
  isSameTaskScope,
  parseHeartbeatPolicy,
  DEFERRED_WAKE_CONTEXT_KEY,
  type WakeupOptions,
} from "./types.js";
import { getAgent } from "./queries.js";
import { resolveSessionBeforeForWakeup } from "./workspace.js";

export async function enqueueWakeup(
  db: Db,
  agentId: string,
  startNextQueuedRunForAgentFn: (agentId: string) => Promise<unknown>,
  opts: WakeupOptions = {},
): Promise<typeof heartbeatRuns.$inferSelect | null> {
  const source = opts.source ?? "on_demand";
  const triggerDetail = opts.triggerDetail ?? null;
  const contextSnapshot: Record<string, unknown> = { ...(opts.contextSnapshot ?? {}) };
  const reason = opts.reason ?? null;
  const payload = opts.payload ?? null;

  const {
    contextSnapshot: enrichedContextSnapshot,
    taskIdFromPayload,
    taskKey,
    wakeCommentId,
  } = enrichWakeContextSnapshot({ contextSnapshot, reason, source, triggerDetail, payload });

  const taskId = readNonEmptyString(enrichedContextSnapshot.taskId) ?? taskIdFromPayload;

  const agent = await getAgent(db, agentId);
  if (!agent) throw notFound("Agent not found");

  if (
    agent.status === "paused" ||
    agent.status === "terminated" ||
    agent.status === "pending_approval"
  ) {
    throw conflict("Agent is not invokable in its current state", { status: agent.status });
  }

  const policy = parseHeartbeatPolicy(agent);

  const writeSkippedRequest = async (reason: string) => {
    await db.insert(agentWakeupRequests).values({
      companyId: agent.companyId,
      agentId,
      source,
      triggerDetail,
      reason,
      payload,
      status: "skipped",
      requestedByActorType: opts.requestedByActorType ?? null,
      requestedByActorId: opts.requestedByActorId ?? null,
      idempotencyKey: opts.idempotencyKey ?? null,
      finishedAt: new Date(),
    });
  };

  if (source === "timer" && !policy.enabled) {
    await writeSkippedRequest("heartbeat.disabled");
    return null;
  }
  if (source !== "timer" && !policy.wakeOnDemand) {
    await writeSkippedRequest("heartbeat.wakeOnDemand.disabled");
    return null;
  }

  const bypassTaskExecutionLock =
    reason === "task_comment_mentioned" ||
    readNonEmptyString(enrichedContextSnapshot.wakeReason) === "task_comment_mentioned";

  // -------------------------------------------------------------------------
  // Task-scoped wakeup path
  // -------------------------------------------------------------------------
  if (taskId && !bypassTaskExecutionLock) {
    const agentNameKey = normalizeAgentNameKey(agent.name);
    const sessionBefore = await resolveSessionBeforeForWakeup(db, agent, taskKey);

    const outcome = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select id from tasks where id = ${taskId} and company_id = ${agent.companyId} for update`,
      );

      const task = await tx
        .select({
          id: tasks.id,
          companyId: tasks.companyId,
          executionRunId: tasks.executionRunId,
          executionAgentNameKey: tasks.executionAgentNameKey,
        })
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.companyId, agent.companyId)))
        .then((rows) => rows[0] ?? null);

      if (!task) {
        await tx.insert(agentWakeupRequests).values({
          companyId: agent.companyId,
          agentId,
          source,
          triggerDetail,
          reason: "task_execution_task_not_found",
          payload,
          status: "skipped",
          requestedByActorType: opts.requestedByActorType ?? null,
          requestedByActorId: opts.requestedByActorId ?? null,
          idempotencyKey: opts.idempotencyKey ?? null,
          finishedAt: new Date(),
        });
        return { kind: "skipped" as const };
      }

      let activeExecutionRun = task.executionRunId
        ? await tx
            .select()
            .from(heartbeatRuns)
            .where(eq(heartbeatRuns.id, task.executionRunId))
            .then((rows) => rows[0] ?? null)
        : null;

      if (activeExecutionRun && activeExecutionRun.status !== "queued" && activeExecutionRun.status !== "running") {
        activeExecutionRun = null;
      }

      if (!activeExecutionRun && task.executionRunId) {
        await tx
          .update(tasks)
          .set({
            executionRunId: null,
            executionAgentNameKey: null,
            executionLockedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(tasks.id, task.id));
      }

      if (!activeExecutionRun) {
        const legacyRun = await tx
          .select()
          .from(heartbeatRuns)
          .where(
            and(
              eq(heartbeatRuns.companyId, task.companyId),
              inArray(heartbeatRuns.status, ["queued", "running"]),
              sql`${heartbeatRuns.contextSnapshot} ->> 'taskId' = ${task.id}`,
            ),
          )
          .orderBy(
            sql`case when ${heartbeatRuns.status} = 'running' then 0 else 1 end`,
            asc(heartbeatRuns.createdAt),
          )
          .limit(1)
          .then((rows) => rows[0] ?? null);

        if (legacyRun) {
          activeExecutionRun = legacyRun;
          const legacyAgent = await tx
            .select({ name: agents.name })
            .from(agents)
            .where(eq(agents.id, legacyRun.agentId))
            .then((rows) => rows[0] ?? null);
          await tx
            .update(tasks)
            .set({
              executionRunId: legacyRun.id,
              executionAgentNameKey: normalizeAgentNameKey(legacyAgent?.name),
              executionLockedAt: new Date(),
              updatedAt: new Date(),
            })
            .where(eq(tasks.id, task.id));
        }
      }

      if (activeExecutionRun) {
        const executionAgent = await tx
          .select({ name: agents.name })
          .from(agents)
          .where(eq(agents.id, activeExecutionRun.agentId))
          .then((rows) => rows[0] ?? null);
        const executionAgentNameKey =
          normalizeAgentNameKey(task.executionAgentNameKey) ??
          normalizeAgentNameKey(executionAgent?.name);
        const isSameExecutionAgent =
          Boolean(executionAgentNameKey) && executionAgentNameKey === agentNameKey;
        const shouldQueueFollowupForCommentWake =
          Boolean(wakeCommentId) &&
          activeExecutionRun.status === "running" &&
          isSameExecutionAgent;

        if (isSameExecutionAgent && !shouldQueueFollowupForCommentWake) {
          const mergedContextSnapshot = mergeCoalescedContextSnapshot(
            activeExecutionRun.contextSnapshot,
            enrichedContextSnapshot,
          );
          const mergedRun = await tx
            .update(heartbeatRuns)
            .set({ contextSnapshot: mergedContextSnapshot, updatedAt: new Date() })
            .where(eq(heartbeatRuns.id, activeExecutionRun.id))
            .returning()
            .then((rows) => rows[0] ?? activeExecutionRun);

          await tx.insert(agentWakeupRequests).values({
            companyId: agent.companyId,
            agentId,
            source,
            triggerDetail,
            reason: "task_execution_same_name",
            payload,
            status: "coalesced",
            coalescedCount: 1,
            requestedByActorType: opts.requestedByActorType ?? null,
            requestedByActorId: opts.requestedByActorId ?? null,
            idempotencyKey: opts.idempotencyKey ?? null,
            runId: mergedRun.id,
            finishedAt: new Date(),
          });

          return { kind: "coalesced" as const, run: mergedRun };
        }

        const deferredPayload = {
          ...(payload ?? {}),
          taskId,
          [DEFERRED_WAKE_CONTEXT_KEY]: enrichedContextSnapshot,
        };

        const existingDeferred = await tx
          .select()
          .from(agentWakeupRequests)
          .where(
            and(
              eq(agentWakeupRequests.companyId, agent.companyId),
              eq(agentWakeupRequests.agentId, agentId),
              eq(agentWakeupRequests.status, "deferred_task_execution"),
              sql`${agentWakeupRequests.payload} ->> 'taskId' = ${task.id}`,
            ),
          )
          .orderBy(asc(agentWakeupRequests.requestedAt))
          .limit(1)
          .then((rows) => rows[0] ?? null);

        if (existingDeferred) {
          const existingDeferredPayload = parseObject(existingDeferred.payload);
          const existingDeferredContext = parseObject(existingDeferredPayload[DEFERRED_WAKE_CONTEXT_KEY]);
          const mergedDeferredContext = mergeCoalescedContextSnapshot(
            existingDeferredContext,
            enrichedContextSnapshot,
          );
          const mergedDeferredPayload = {
            ...existingDeferredPayload,
            ...(payload ?? {}),
            taskId,
            [DEFERRED_WAKE_CONTEXT_KEY]: mergedDeferredContext,
          };
          await tx
            .update(agentWakeupRequests)
            .set({
              payload: mergedDeferredPayload,
              coalescedCount: (existingDeferred.coalescedCount ?? 0) + 1,
              updatedAt: new Date(),
            })
            .where(eq(agentWakeupRequests.id, existingDeferred.id));
          return { kind: "deferred" as const };
        }

        await tx.insert(agentWakeupRequests).values({
          companyId: agent.companyId,
          agentId,
          source,
          triggerDetail,
          reason: "task_execution_deferred",
          payload: deferredPayload,
          status: "deferred_task_execution",
          requestedByActorType: opts.requestedByActorType ?? null,
          requestedByActorId: opts.requestedByActorId ?? null,
          idempotencyKey: opts.idempotencyKey ?? null,
        });
        return { kind: "deferred" as const };
      }

      // No active execution — create a new run
      const wakeupRequest = await tx
        .insert(agentWakeupRequests)
        .values({
          companyId: agent.companyId,
          agentId,
          source,
          triggerDetail,
          reason,
          payload,
          status: "queued",
          requestedByActorType: opts.requestedByActorType ?? null,
          requestedByActorId: opts.requestedByActorId ?? null,
          idempotencyKey: opts.idempotencyKey ?? null,
        })
        .returning()
        .then((rows) => rows[0]);

      const newRun = await tx
        .insert(heartbeatRuns)
        .values({
          companyId: agent.companyId,
          agentId,
          invocationSource: source,
          triggerDetail,
          status: "queued",
          wakeupRequestId: wakeupRequest.id,
          contextSnapshot: enrichedContextSnapshot,
          sessionIdBefore: sessionBefore,
        })
        .returning()
        .then((rows) => rows[0]);

      await tx
        .update(agentWakeupRequests)
        .set({ runId: newRun.id, updatedAt: new Date() })
        .where(eq(agentWakeupRequests.id, wakeupRequest.id));

      await tx
        .update(tasks)
        .set({
          executionRunId: newRun.id,
          executionAgentNameKey: agentNameKey,
          executionLockedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(tasks.id, task.id));

      return { kind: "queued" as const, run: newRun };
    });

    if (outcome.kind === "deferred" || outcome.kind === "skipped") return null;
    if (outcome.kind === "coalesced") return outcome.run;

    const newRun = outcome.run;
    publishLiveEvent({
      companyId: newRun.companyId,
      type: "heartbeat.run.queued",
      payload: {
        runId: newRun.id,
        agentId: newRun.agentId,
        invocationSource: newRun.invocationSource,
        triggerDetail: newRun.triggerDetail,
        wakeupRequestId: newRun.wakeupRequestId,
      },
    });

    await startNextQueuedRunForAgentFn(agent.id);
    return newRun;
  }

  // -------------------------------------------------------------------------
  // Non-task-scoped wakeup path
  // -------------------------------------------------------------------------
  const activeRuns = await db
    .select()
    .from(heartbeatRuns)
    .where(and(eq(heartbeatRuns.agentId, agentId), inArray(heartbeatRuns.status, ["queued", "running"])))
    .orderBy(desc(heartbeatRuns.createdAt));

  const sameScopeQueuedRun = activeRuns.find(
    (candidate) => candidate.status === "queued" && isSameTaskScope(runTaskKey(candidate), taskKey),
  );
  const sameScopeRunningRun = activeRuns.find(
    (candidate) => candidate.status === "running" && isSameTaskScope(runTaskKey(candidate), taskKey),
  );
  const shouldQueueFollowupForCommentWake =
    Boolean(wakeCommentId) && Boolean(sameScopeRunningRun) && !sameScopeQueuedRun;

  const coalescedTargetRun =
    sameScopeQueuedRun ??
    (shouldQueueFollowupForCommentWake ? null : sameScopeRunningRun ?? null);

  if (coalescedTargetRun) {
    const mergedContextSnapshot = mergeCoalescedContextSnapshot(
      coalescedTargetRun.contextSnapshot,
      contextSnapshot,
    );
    const mergedRun = await db
      .update(heartbeatRuns)
      .set({ contextSnapshot: mergedContextSnapshot, updatedAt: new Date() })
      .where(eq(heartbeatRuns.id, coalescedTargetRun.id))
      .returning()
      .then((rows) => rows[0] ?? coalescedTargetRun);

    await db.insert(agentWakeupRequests).values({
      companyId: agent.companyId,
      agentId,
      source,
      triggerDetail,
      reason,
      payload,
      status: "coalesced",
      coalescedCount: 1,
      requestedByActorType: opts.requestedByActorType ?? null,
      requestedByActorId: opts.requestedByActorId ?? null,
      idempotencyKey: opts.idempotencyKey ?? null,
      runId: mergedRun.id,
      finishedAt: new Date(),
    });
    return mergedRun;
  }

  const wakeupRequest = await db
    .insert(agentWakeupRequests)
    .values({
      companyId: agent.companyId,
      agentId,
      source,
      triggerDetail,
      reason,
      payload,
      status: "queued",
      requestedByActorType: opts.requestedByActorType ?? null,
      requestedByActorId: opts.requestedByActorId ?? null,
      idempotencyKey: opts.idempotencyKey ?? null,
    })
    .returning()
    .then((rows) => rows[0]);

  const sessionBefore = await resolveSessionBeforeForWakeup(db, agent, taskKey);

  const newRun = await db
    .insert(heartbeatRuns)
    .values({
      companyId: agent.companyId,
      agentId,
      invocationSource: source,
      triggerDetail,
      status: "queued",
      wakeupRequestId: wakeupRequest.id,
      contextSnapshot: enrichedContextSnapshot,
      sessionIdBefore: sessionBefore,
    })
    .returning()
    .then((rows) => rows[0]);

  await db
    .update(agentWakeupRequests)
    .set({ runId: newRun.id, updatedAt: new Date() })
    .where(eq(agentWakeupRequests.id, wakeupRequest.id));

  publishLiveEvent({
    companyId: newRun.companyId,
    type: "heartbeat.run.queued",
    payload: {
      runId: newRun.id,
      agentId: newRun.agentId,
      invocationSource: newRun.invocationSource,
      triggerDetail: newRun.triggerDetail,
      wakeupRequestId: newRun.wakeupRequestId,
    },
  });

  await startNextQueuedRunForAgentFn(agent.id);
  return newRun;
}

export async function tickTimers(
  db: Db,
  now: Date,
  enqueueWakeupFn: (agentId: string, opts: WakeupOptions) => Promise<typeof heartbeatRuns.$inferSelect | null>,
): Promise<{ checked: number; enqueued: number; skipped: number }> {
  const allAgents = await db.select().from(agents);
  let checked = 0;
  let enqueued = 0;
  let skipped = 0;

  for (const agent of allAgents) {
    if (
      agent.status === "paused" ||
      agent.status === "terminated" ||
      agent.status === "pending_approval"
    )
      continue;
    const policy = parseHeartbeatPolicy(agent);
    if (!policy.enabled || policy.intervalSec <= 0) continue;

    checked += 1;
    const baseline = new Date(agent.lastHeartbeatAt ?? agent.createdAt).getTime();
    const elapsedMs = now.getTime() - baseline;
    if (elapsedMs < policy.intervalSec * 1000) continue;

    const run = await enqueueWakeupFn(agent.id, {
      source: "timer",
      triggerDetail: "system",
      reason: "heartbeat_timer",
      requestedByActorType: "system",
      requestedByActorId: "heartbeat_scheduler",
      contextSnapshot: {
        source: "scheduler",
        reason: "interval_elapsed",
        now: now.toISOString(),
      },
    });
    if (run) enqueued += 1;
    else skipped += 1;
  }

  return { checked, enqueued, skipped };
}

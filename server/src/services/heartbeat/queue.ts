import { eq, and, asc, sql, inArray } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, heartbeatRuns, heartbeatRunEvents } from "@arkvo/db";
import { publishLiveEvent } from "../live-events.js";
import { logger } from "../../middleware/logger.js";
import { withAgentStartLock, parseHeartbeatPolicy } from "./types.js";
import { getAgent, getRun } from "./queries.js";
import { setRunStatus, setWakeupStatus } from "./events.js";

export async function countRunningRunsForAgent(db: Db, agentId: string): Promise<number> {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)` })
    .from(heartbeatRuns)
    .where(and(eq(heartbeatRuns.agentId, agentId), eq(heartbeatRuns.status, "running")));
  return Number(count ?? 0);
}

export async function claimQueuedRun(
  db: Db,
  run: typeof heartbeatRuns.$inferSelect,
): Promise<typeof heartbeatRuns.$inferSelect | null> {
  if (run.status !== "queued") return run;
  const claimedAt = new Date();
  const claimed = await db
    .update(heartbeatRuns)
    .set({ status: "running", startedAt: run.startedAt ?? claimedAt, updatedAt: claimedAt })
    .where(and(eq(heartbeatRuns.id, run.id), eq(heartbeatRuns.status, "queued")))
    .returning()
    .then((rows) => rows[0] ?? null);
  if (!claimed) return null;

  publishLiveEvent({
    companyId: claimed.companyId,
    type: "heartbeat.run.status",
    payload: {
      runId: claimed.id,
      agentId: claimed.agentId,
      status: claimed.status,
      invocationSource: claimed.invocationSource,
      triggerDetail: claimed.triggerDetail,
      error: claimed.error ?? null,
      errorCode: claimed.errorCode ?? null,
      startedAt: claimed.startedAt ? new Date(claimed.startedAt).toISOString() : null,
      finishedAt: claimed.finishedAt ? new Date(claimed.finishedAt).toISOString() : null,
    },
  });

  await setWakeupStatus(db, claimed.wakeupRequestId, "claimed", { claimedAt });
  return claimed;
}

/**
 * Starts the next queued run(s) for an agent up to the concurrency limit.
 * `executeRunFn` is injected to break the circular dependency with executor.ts.
 */
export async function startNextQueuedRunForAgent(
  db: Db,
  agentId: string,
  executeRunFn: (runId: string) => Promise<void>,
): Promise<Array<typeof heartbeatRuns.$inferSelect>> {
  return withAgentStartLock(agentId, async () => {
    const agent = await getAgent(db, agentId);
    if (!agent) return [];
    const policy = parseHeartbeatPolicy(agent);
    const runningCount = await countRunningRunsForAgent(db, agentId);
    const availableSlots = Math.max(0, policy.maxConcurrentRuns - runningCount);
    if (availableSlots <= 0) return [];

    const queuedRuns = await db
      .select()
      .from(heartbeatRuns)
      .where(and(eq(heartbeatRuns.agentId, agentId), eq(heartbeatRuns.status, "queued")))
      .orderBy(asc(heartbeatRuns.createdAt))
      .limit(availableSlots);
    if (queuedRuns.length === 0) return [];

    const claimedRuns: Array<typeof heartbeatRuns.$inferSelect> = [];
    for (const queuedRun of queuedRuns) {
      const claimed = await claimQueuedRun(db, queuedRun);
      if (claimed) claimedRuns.push(claimed);
    }
    if (claimedRuns.length === 0) return [];

    for (const claimedRun of claimedRuns) {
      void executeRunFn(claimedRun.id).catch((err) => {
        logger.error({ err, runId: claimedRun.id }, "queued heartbeat execution failed");
      });
    }
    return claimedRuns;
  });
}

/**
 * Reaps runs that lost their process (e.g. server restart).
 * `releaseTaskExecutionFn` and `startNextFn` are injected to break circular deps.
 */
export async function reapOrphanedRuns(
  db: Db,
  runningProcesses: Map<string, unknown>,
  releaseTaskExecutionFn: (run: typeof heartbeatRuns.$inferSelect) => Promise<unknown>,
  finalizeAgentStatusFn: (agentId: string, outcome: "failed") => Promise<void>,
  startNextFn: (agentId: string) => Promise<unknown>,
  opts?: { staleThresholdMs?: number },
): Promise<{ reaped: number; runIds: string[] }> {
  const staleThresholdMs = opts?.staleThresholdMs ?? 0;
  const now = new Date();

  const activeRuns = await db
    .select()
    .from(heartbeatRuns)
    .where(inArray(heartbeatRuns.status, ["queued", "running"]));

  const reaped: string[] = [];

  for (const run of activeRuns) {
    if (runningProcesses.has(run.id)) continue;

    if (staleThresholdMs > 0) {
      const refTime = run.updatedAt ? new Date(run.updatedAt).getTime() : 0;
      if (now.getTime() - refTime < staleThresholdMs) continue;
    }

    await setRunStatus(db, run.id, "failed", {
      error: "Process lost -- server may have restarted",
      errorCode: "process_lost",
      finishedAt: now,
    });
    await setWakeupStatus(db, run.wakeupRequestId, "failed", {
      finishedAt: now,
      error: "Process lost -- server may have restarted",
    });
    const updatedRun = await getRun(db, run.id);
    if (updatedRun) {
      await db.insert(heartbeatRunEvents).values({
        companyId: updatedRun.companyId,
        runId: updatedRun.id,
        agentId: updatedRun.agentId,
        seq: 1,
        eventType: "lifecycle",
        stream: "system",
        level: "error",
        message: "Process lost -- server may have restarted",
      });
      await releaseTaskExecutionFn(updatedRun);
    }
    await finalizeAgentStatusFn(run.agentId, "failed");
    await startNextFn(run.agentId);
    runningProcesses.delete(run.id);
    reaped.push(run.id);
  }

  if (reaped.length > 0) {
    logger.warn({ reapedCount: reaped.length, runIds: reaped }, "reaped orphaned heartbeat runs");
  }
  return { reaped: reaped.length, runIds: reaped };
}

export async function cancelActiveForAgent(
  db: Db,
  agentId: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  runningProcesses: Map<string, { child: { kill: (...args: any[]) => any; killed: boolean }; graceSec: number }>,
  releaseTaskExecutionFn: (run: typeof heartbeatRuns.$inferSelect) => Promise<unknown>,
): Promise<number> {
  const runs = await db
    .select()
    .from(heartbeatRuns)
    .where(and(eq(heartbeatRuns.agentId, agentId), inArray(heartbeatRuns.status, ["queued", "running"])));

  for (const run of runs) {
    await setRunStatus(db, run.id, "cancelled", {
      finishedAt: new Date(),
      error: "Cancelled due to agent pause",
      errorCode: "cancelled",
    });
    await setWakeupStatus(db, run.wakeupRequestId, "cancelled", {
      finishedAt: new Date(),
      error: "Cancelled due to agent pause",
    });

    const running = runningProcesses.get(run.id);
    if (running) {
      running.child.kill("SIGTERM");
      runningProcesses.delete(run.id);
    }
    await releaseTaskExecutionFn(run);
  }

  return runs.length;
}

/**
 * heartbeat/index.ts
 *
 * Public API facade for the heartbeat service.
 * Wires all sub-modules together and resolves circular dependencies
 * (executeRun ↔ releaseTaskExecutionAndPromote ↔ startNextQueuedRunForAgent)
 * via late-binding wrapper functions.
 */

import { eq, and, desc, gt, asc } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agentRuntimeState, agentTaskSessions, heartbeatRuns, heartbeatRunEvents } from "@arkvo/db";
import { notFound } from "../../errors.js";
import { runningProcesses } from "../../adapters/index.js";
import { getRunLogStore } from "../run-log-store.js";

// Sub-module imports
import { readNonEmptyString, type WakeupOptions } from "./types.js";
import { getAgent, getRun, getRuntimeState } from "./queries.js";
import { ensureRuntimeState, clearTaskSessions } from "./session.js";
import { setRunStatus, setWakeupStatus, appendRunEvent, finalizeAgentStatus } from "./events.js";
import { countRunningRunsForAgent, claimQueuedRun, startNextQueuedRunForAgent, reapOrphanedRuns, cancelActiveForAgent } from "./queue.js";
import { executeRun } from "./executor.js";
import { releaseTaskExecutionAndPromote } from "./task-lock.js";
import { enqueueWakeup, tickTimers } from "./scheduler.js";

// Re-exports for consumers that import directly from the heartbeat module
export type { ResolvedWorkspaceForRun } from "./workspace.js";
export { resolveRuntimeSessionParamsForWorkspace, shouldResetTaskSessionForWake } from "./workspace.js";

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function heartbeatService(db: Db) {
  const runLogStore = getRunLogStore();

  // -------------------------------------------------------------------------
  // Late-binding wrappers — break circular deps at runtime
  // -------------------------------------------------------------------------

  const _executeRun = (runId: string) =>
    executeRun(
      {
        db,
        releaseTaskExecutionAndPromote: (run) => _releaseTaskExecutionAndPromote(run),
        startNextQueuedRunForAgent: (agentId) => _startNextQueuedRunForAgent(agentId),
      },
      runId,
    );

  const _startNextQueuedRunForAgent = (agentId: string) =>
    startNextQueuedRunForAgent(db, agentId, _executeRun);

  const _releaseTaskExecutionAndPromote = (run: typeof heartbeatRuns.$inferSelect) =>
    releaseTaskExecutionAndPromote(db, run, _startNextQueuedRunForAgent);

  const _enqueueWakeup = (agentId: string, opts: WakeupOptions = {}) =>
    enqueueWakeup(db, agentId, _startNextQueuedRunForAgent, opts);

  const _finalizeAgentStatus = (
    agentId: string,
    outcome: "succeeded" | "failed" | "cancelled" | "timed_out",
  ) => finalizeAgentStatus(db, agentId, outcome, (id) => countRunningRunsForAgent(db, id));

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  return {
    list: (companyId: string, agentId?: string, limit?: number) => {
      const query = db
        .select()
        .from(heartbeatRuns)
        .where(
          agentId
            ? and(eq(heartbeatRuns.companyId, companyId), eq(heartbeatRuns.agentId, agentId))
            : eq(heartbeatRuns.companyId, companyId),
        )
        .orderBy(desc(heartbeatRuns.createdAt));
      if (limit) return query.limit(limit);
      return query;
    },

    getRun: (runId: string) => getRun(db, runId),

    getRuntimeState: async (agentId: string) => {
      const state = await getRuntimeState(db, agentId);
      const agent = await getAgent(db, agentId);
      if (!agent) return null;
      const ensured = state ?? (await ensureRuntimeState(db, agent));
      const latestTaskSession = await db
        .select()
        .from(agentTaskSessions)
        .where(and(eq(agentTaskSessions.companyId, agent.companyId), eq(agentTaskSessions.agentId, agent.id)))
        .orderBy(desc(agentTaskSessions.updatedAt))
        .limit(1)
        .then((rows) => rows[0] ?? null);
      return {
        ...ensured,
        sessionDisplayId: latestTaskSession?.sessionDisplayId ?? ensured.sessionId,
        sessionParamsJson: latestTaskSession?.sessionParamsJson ?? null,
      };
    },

    listTaskSessions: async (agentId: string) => {
      const agent = await getAgent(db, agentId);
      if (!agent) throw notFound("Agent not found");
      return db
        .select()
        .from(agentTaskSessions)
        .where(and(eq(agentTaskSessions.companyId, agent.companyId), eq(agentTaskSessions.agentId, agentId)))
        .orderBy(desc(agentTaskSessions.updatedAt), desc(agentTaskSessions.createdAt));
    },

    resetRuntimeSession: async (agentId: string, opts?: { taskKey?: string | null }) => {
      const agent = await getAgent(db, agentId);
      if (!agent) throw notFound("Agent not found");
      await ensureRuntimeState(db, agent);
      const taskKey = readNonEmptyString(opts?.taskKey);
      const clearedTaskSessions = await clearTaskSessions(
        db,
        agent.companyId,
        agent.id,
        taskKey ? { taskKey, adapterType: agent.adapterType } : undefined,
      );
      const runtimePatch: Partial<typeof agentRuntimeState.$inferInsert> = {
        sessionId: null,
        lastError: null,
        updatedAt: new Date(),
      };
      if (!taskKey) {
        runtimePatch.stateJson = {};
      }
      const updated = await db
        .update(agentRuntimeState)
        .set(runtimePatch)
        .where(eq(agentRuntimeState.agentId, agentId))
        .returning()
        .then((rows) => rows[0] ?? null);
      if (!updated) return null;
      return { ...updated, sessionDisplayId: null, sessionParamsJson: null, clearedTaskSessions };
    },

    listEvents: (runId: string, afterSeq = 0, limit = 200) =>
      db
        .select()
        .from(heartbeatRunEvents)
        .where(and(eq(heartbeatRunEvents.runId, runId), gt(heartbeatRunEvents.seq, afterSeq)))
        .orderBy(asc(heartbeatRunEvents.seq))
        .limit(Math.max(1, Math.min(limit, 1000))),

    readLog: async (runId: string, opts?: { offset?: number; limitBytes?: number }) => {
      const run = await getRun(db, runId);
      if (!run) throw notFound("Heartbeat run not found");
      if (!run.logStore || !run.logRef) throw notFound("Run log not found");
      const result = await runLogStore.read(
        { store: run.logStore as "local_file", logRef: run.logRef },
        opts,
      );
      return { runId, store: run.logStore, logRef: run.logRef, ...result };
    },

    invoke: async (
      agentId: string,
      source: "timer" | "assignment" | "on_demand" | "automation" = "on_demand",
      contextSnapshot: Record<string, unknown> = {},
      triggerDetail: "manual" | "ping" | "callback" | "system" = "manual",
      actor?: { actorType?: "user" | "agent" | "system"; actorId?: string | null },
    ) =>
      _enqueueWakeup(agentId, {
        source,
        triggerDetail,
        contextSnapshot,
        requestedByActorType: actor?.actorType,
        requestedByActorId: actor?.actorId ?? null,
      }),

    wakeup: _enqueueWakeup,

    reapOrphanedRuns: (opts?: { staleThresholdMs?: number }) =>
      reapOrphanedRuns(
        db,
        runningProcesses,
        _releaseTaskExecutionAndPromote,
        (agentId) => _finalizeAgentStatus(agentId, "failed"),
        _startNextQueuedRunForAgent,
        opts,
      ),

    tickTimers: (now = new Date()) => tickTimers(db, now, _enqueueWakeup),

    executeRun: _executeRun,

    cancelRun: async (runId: string) => {
      const run = await getRun(db, runId);
      if (!run) throw notFound("Heartbeat run not found");
      if (run.status !== "running" && run.status !== "queued") return run;

      const running = runningProcesses.get(run.id);
      if (running) {
        running.child.kill("SIGTERM");
        const graceMs = Math.max(1, running.graceSec) * 1000;
        setTimeout(() => {
          if (!running.child.killed) running.child.kill("SIGKILL");
        }, graceMs);
      }

      const cancelled = await setRunStatus(db, run.id, "cancelled", {
        finishedAt: new Date(),
        error: "Cancelled by control plane",
        errorCode: "cancelled",
      });
      await setWakeupStatus(db, run.wakeupRequestId, "cancelled", {
        finishedAt: new Date(),
        error: "Cancelled by control plane",
      });

      if (cancelled) {
        await appendRunEvent(db, cancelled, 1, {
          eventType: "lifecycle",
          stream: "system",
          level: "warn",
          message: "run cancelled",
        });
        await _releaseTaskExecutionAndPromote(cancelled);
      }

      runningProcesses.delete(run.id);
      await _finalizeAgentStatus(run.agentId, "cancelled");
      await _startNextQueuedRunForAgent(run.agentId);
      return cancelled;
    },

    cancelActiveForAgent: (agentId: string) =>
      cancelActiveForAgent(db, agentId, runningProcesses, _releaseTaskExecutionAndPromote),

    getActiveRunForAgent: async (agentId: string) => {
      const [run] = await db
        .select()
        .from(heartbeatRuns)
        .where(and(eq(heartbeatRuns.agentId, agentId), eq(heartbeatRuns.status, "running")))
        .orderBy(desc(heartbeatRuns.startedAt))
        .limit(1);
      return run ?? null;
    },
  };
}

// ---------------------------------------------------------------------------
// Convenience type re-export
// ---------------------------------------------------------------------------

export type HeartbeatService = ReturnType<typeof heartbeatService>;

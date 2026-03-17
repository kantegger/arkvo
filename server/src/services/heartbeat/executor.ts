import fs from "node:fs/promises";
import { eq, and } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, heartbeatRuns, tasks, projects, projectWorkspaces } from "@arkvo/db";
import { logger } from "../../middleware/logger.js";
import { getServerAdapter, runningProcesses } from "../../adapters/index.js";
import type { AdapterExecutionResult, AdapterInvocationMeta } from "../../adapters/index.js";
import { createLocalAgentJwt } from "../../agent-auth-jwt.js";
import { parseObject } from "../../adapters/utils.js";
import { secretService } from "../secrets.js";
import { skillService } from "../skills.js";
import { goalService } from "../goals.js";
import { getRunLogStore, type RunLogHandle } from "../run-log-store.js";
import { publishLiveEvent } from "../live-events.js";
import { type HeartbeatRunPhase, classifyRunError } from "@arkvo/shared";
import {
  readNonEmptyString,
  appendExcerpt,
  truncateDisplayId,
  parseTaskAssigneeAdapterOverrides,
  getAdapterSessionCodec,
  normalizeSessionParams,
  resolveNextSessionState,
  MAX_LIVE_LOG_CHUNK_BYTES,
} from "./types.js";
import { getAgent, getRun } from "./queries.js";
import {
  resolveWorkspaceForRun,
  resolveRuntimeSessionParamsForWorkspace,
  shouldResetTaskSessionForWake,
  describeSessionResetReason,
} from "./workspace.js";
import { ensureRuntimeState, upsertTaskSession, clearTaskSessions } from "./session.js";
import { setRunStatus, setWakeupStatus, appendRunEvent, finalizeAgentStatus } from "./events.js";
import { updateRuntimeState } from "./budget.js";
import { claimQueuedRun, countRunningRunsForAgent } from "./queue.js";
import { getTaskSession } from "./queries.js";

// ---------------------------------------------------------------------------
// Injected callbacks (break circular deps with task-lock and queue)
// ---------------------------------------------------------------------------

export interface ExecutorDeps {
  db: Db;
  releaseTaskExecutionAndPromote: (run: typeof heartbeatRuns.$inferSelect) => Promise<unknown>;
  startNextQueuedRunForAgent: (agentId: string) => Promise<unknown>;
}

// ---------------------------------------------------------------------------
// Phase visibility
// ---------------------------------------------------------------------------

function publishPhase(
  companyId: string,
  runId: string,
  agentId: string,
  phase: HeartbeatRunPhase,
) {
  publishLiveEvent({
    companyId,
    type: "heartbeat.run.phase",
    payload: { runId, agentId, phase },
  });
}

// ---------------------------------------------------------------------------
// Core execution
// ---------------------------------------------------------------------------

export async function executeRun(deps: ExecutorDeps, runId: string): Promise<void> {
  const { db } = deps;
  let run = await getRun(db, runId);
  if (!run) return;
  if (run.status !== "queued" && run.status !== "running") return;

  if (run.status === "queued") {
    const claimed = await claimQueuedRun(db, run);
    if (!claimed) return; // Another worker claimed or finalized this run
    run = claimed;
  }

  publishPhase(run.companyId, run.id, run.agentId, "preparing");

  const agent = await getAgent(db, run.agentId);
  if (!agent) {
    await setRunStatus(db, runId, "failed", {
      error: "Agent not found",
      errorCode: "agent_not_found",
      finishedAt: new Date(),
    });
    await setWakeupStatus(db, run.wakeupRequestId, "failed", {
      finishedAt: new Date(),
      error: "Agent not found",
    });
    const failedRun = await getRun(db, runId);
    if (failedRun) await deps.releaseTaskExecutionAndPromote(failedRun);
    return;
  }

  const runtime = await ensureRuntimeState(db, agent);
  const context = parseObject(run.contextSnapshot);
  const taskKey = readNonEmptyString(context.taskKey) ??
    readNonEmptyString(context.taskId) ??
    readNonEmptyString(context.taskId) ??
    null;
  const sessionCodec = getAdapterSessionCodec(agent.adapterType);
  const taskId = readNonEmptyString(context.taskId);
  const taskAssigneeConfig = taskId
    ? await db
        .select({
          assigneeAgentId: tasks.assigneeAgentId,
          assigneeAdapterOverrides: tasks.assigneeAdapterOverrides,
        })
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.companyId, agent.companyId)))
        .then((rows) => rows[0] ?? null)
    : null;

  const taskAssigneeOverrides =
    taskAssigneeConfig && taskAssigneeConfig.assigneeAgentId === agent.id
      ? parseTaskAssigneeAdapterOverrides(taskAssigneeConfig.assigneeAdapterOverrides)
      : null;

  const taskSession = taskKey
    ? await getTaskSession(db, agent.companyId, agent.id, agent.adapterType, taskKey)
    : null;

  const resetTaskSession = shouldResetTaskSessionForWake(context);
  const sessionResetReason = describeSessionResetReason(context);
  const taskSessionForRun = resetTaskSession ? null : taskSession;
  const previousSessionParams = normalizeSessionParams(
    sessionCodec.deserialize(taskSessionForRun?.sessionParamsJson ?? null),
  );
  const resolvedWorkspace = await resolveWorkspaceForRun(
    db,
    agent,
    context,
    previousSessionParams,
    { useProjectWorkspace: taskAssigneeOverrides?.useProjectWorkspace ?? null },
  );
  const runtimeSessionResolution = resolveRuntimeSessionParamsForWorkspace({
    agentId: agent.id,
    previousSessionParams,
    resolvedWorkspace,
  });
  const runtimeSessionParams = runtimeSessionResolution.sessionParams;
  const runtimeWorkspaceWarnings = [
    ...resolvedWorkspace.warnings,
    ...(runtimeSessionResolution.warning ? [runtimeSessionResolution.warning] : []),
    ...(resetTaskSession && sessionResetReason
      ? [
          taskKey
            ? `Skipping saved session resume for task "${taskKey}" because ${sessionResetReason}.`
            : `Skipping saved session resume because ${sessionResetReason}.`,
        ]
      : []),
  ];
  // Auto-provision workspace if task has a project but none was resolved
  if (
    resolvedWorkspace.source === "agent_home" &&
    resolvedWorkspace.projectId &&
    taskId
  ) {
    const { resolveDefaultProjectWorkspaceDir } = await import("../../home-paths.js");
    const defaultCwd = resolveDefaultProjectWorkspaceDir(resolvedWorkspace.projectId);
    let mkdirOk = false;
    try {
      await fs.mkdir(defaultCwd, { recursive: true });
      mkdirOk = true;
    } catch (mkdirErr) {
      logger.warn({ err: mkdirErr, path: defaultCwd }, "Failed to create project workspace directory — skipping auto-provision");
    }

    if (mkdirOk) {
      // Only insert workspace row if directory was actually created
      const existingWs = await db
        .select()
        .from(projectWorkspaces)
        .where(eq(projectWorkspaces.projectId, resolvedWorkspace.projectId))
        .then((rows) => rows[0] ?? null);

      if (!existingWs) {
        const proj = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, resolvedWorkspace.projectId)).then((r) => r[0]);
        await db.insert(projectWorkspaces).values({
          companyId: agent.companyId,
          projectId: resolvedWorkspace.projectId,
          name: proj?.name ?? "Auto workspace",
          cwd: defaultCwd,
          isPrimary: true,
        });
      }

      resolvedWorkspace.cwd = defaultCwd;
      resolvedWorkspace.source = "project_primary";
      resolvedWorkspace.warnings.push(
        `Auto-provisioned project workspace at "${defaultCwd}".`,
      );
    }
  }

  context.arkvoWorkspace = {
    cwd: resolvedWorkspace.cwd,
    source: resolvedWorkspace.source,
    projectId: resolvedWorkspace.projectId,
    workspaceId: resolvedWorkspace.workspaceId,
    repoUrl: resolvedWorkspace.repoUrl,
    repoRef: resolvedWorkspace.repoRef,
  };
  context.arkvoWorkspaces = resolvedWorkspace.workspaceHints;
  if (resolvedWorkspace.projectId && !readNonEmptyString(context.projectId)) {
    context.projectId = resolvedWorkspace.projectId;
  }
  const runtimeSessionFallback = taskKey || resetTaskSession ? null : runtime.sessionId;
  const previousSessionDisplayId = truncateDisplayId(
    taskSessionForRun?.sessionDisplayId ??
      (sessionCodec.getDisplayId ? sessionCodec.getDisplayId(runtimeSessionParams) : null) ??
      readNonEmptyString(runtimeSessionParams?.sessionId) ??
      runtimeSessionFallback,
  );
  const runtimeForAdapter = {
    sessionId: readNonEmptyString(runtimeSessionParams?.sessionId) ?? runtimeSessionFallback,
    sessionParams: runtimeSessionParams,
    sessionDisplayId: previousSessionDisplayId,
    taskKey,
  };

  let seq = 1;
  let handle: RunLogHandle | null = null;
  let stdoutExcerpt = "";
  let stderrExcerpt = "";
  const runLogStore = getRunLogStore();
  const secretsSvc = secretService(db);

  try {
    const startedAt = run.startedAt ?? new Date();
    const runningWithSession = await db
      .update(heartbeatRuns)
      .set({
        startedAt,
        sessionIdBefore: runtimeForAdapter.sessionDisplayId ?? runtimeForAdapter.sessionId,
        updatedAt: new Date(),
      })
      .where(eq(heartbeatRuns.id, run.id))
      .returning()
      .then((rows) => rows[0] ?? null);
    if (runningWithSession) run = runningWithSession;

    const runningAgent = await db
      .update(agents)
      .set({ status: "running", updatedAt: new Date() })
      .where(eq(agents.id, agent.id))
      .returning()
      .then((rows) => rows[0] ?? null);

    if (runningAgent) {
      publishLiveEvent({
        companyId: runningAgent.companyId,
        type: "agent.status",
        payload: { agentId: runningAgent.id, status: runningAgent.status, outcome: "running" },
      });
    }

    const currentRun = run;
    await appendRunEvent(db, currentRun, seq++, {
      eventType: "lifecycle",
      stream: "system",
      level: "info",
      message: "run started",
    });

    handle = await runLogStore.begin({ companyId: run.companyId, agentId: run.agentId, runId });

    await db
      .update(heartbeatRuns)
      .set({ logStore: handle.store, logRef: handle.logRef, updatedAt: new Date() })
      .where(eq(heartbeatRuns.id, runId));

    const onLog = async (stream: "stdout" | "stderr", chunk: string) => {
      if (stream === "stdout") stdoutExcerpt = appendExcerpt(stdoutExcerpt, chunk);
      if (stream === "stderr") stderrExcerpt = appendExcerpt(stderrExcerpt, chunk);

      if (handle) {
        await runLogStore.append(handle, { stream, chunk, ts: new Date().toISOString() });
      }

      const payloadChunk =
        chunk.length > MAX_LIVE_LOG_CHUNK_BYTES
          ? chunk.slice(chunk.length - MAX_LIVE_LOG_CHUNK_BYTES)
          : chunk;

      publishLiveEvent({
        companyId: run.companyId,
        type: "heartbeat.run.log",
        payload: {
          runId: run.id,
          agentId: run.agentId,
          stream,
          chunk: payloadChunk,
          truncated: payloadChunk.length !== chunk.length,
        },
      });
    };

    for (const warning of runtimeWorkspaceWarnings) {
      await onLog("stderr", `[arkvo] ${warning}\n`);
    }

    // Load hot-loaded skills for this agent (merged with project skills)
    const skillsSvc = skillService(db);
    const resolvedProjectId = readNonEmptyString(context.projectId) ?? resolvedWorkspace.projectId ?? null;
    const agentSkillsData = await skillsSvc.loadSkillsForExecution(agent.id, resolvedProjectId);
    if (agentSkillsData.length > 0) {
      context.arkvoSkills = agentSkillsData;
    }

    // Inject goal chain and budget context if task has a goal
    const taskGoalId = readNonEmptyString(context.goalId) ??
      (taskId
        ? await db.select({ goalId: tasks.goalId }).from(tasks).where(eq(tasks.id, taskId)).then((r) => r[0]?.goalId ?? null)
        : null);
    if (taskGoalId) {
      const goalsSvc = goalService(db);
      const [goalChain, budgetSummary] = await Promise.all([
        goalsSvc.getGoalChain(taskGoalId),
        goalsSvc.getBudgetSummary(taskGoalId),
      ]);
      if (goalChain.length > 0) {
        context.arkvoGoalChain = goalChain.map((g) => ({
          id: g.id,
          title: g.title,
          level: g.level,
          status: g.status,
          priority: g.priority,
        }));
      }
      if (budgetSummary && budgetSummary.budgetCents > 0) {
        context.arkvoGoalBudget = budgetSummary;
      }
    }

    publishPhase(run.companyId, run.id, run.agentId, "starting");

    const config = parseObject(agent.adapterConfig);
    const mergedConfig = taskAssigneeOverrides?.adapterConfig
      ? { ...config, ...taskAssigneeOverrides.adapterConfig }
      : config;
    const { config: resolvedConfig, secretKeys } =
      await secretsSvc.resolveAdapterConfigForRuntime(agent.companyId, mergedConfig);

    const onAdapterMeta = async (meta: AdapterInvocationMeta) => {
      if (meta.env && secretKeys.size > 0) {
        for (const key of secretKeys) {
          if (key in meta.env) meta.env[key] = "***REDACTED***";
        }
      }
      await appendRunEvent(db, currentRun, seq++, {
        eventType: "adapter.invoke",
        stream: "system",
        level: "info",
        message: "adapter invocation",
        payload: meta as unknown as Record<string, unknown>,
      });
    };

    const adapter = getServerAdapter(agent.adapterType);
    const authToken = adapter.supportsLocalAgentJwt
      ? createLocalAgentJwt(agent.id, agent.companyId, agent.adapterType, run.id)
      : null;
    if (adapter.supportsLocalAgentJwt && !authToken) {
      logger.warn(
        { companyId: agent.companyId, agentId: agent.id, runId: run.id, adapterType: agent.adapterType },
        "local agent jwt secret missing or invalid; running without injected ARKVO_API_KEY",
      );
    }

    publishPhase(run.companyId, run.id, run.agentId, "executing");

    const adapterResult: AdapterExecutionResult = await adapter.execute({
      runId: run.id,
      agent,
      runtime: runtimeForAdapter,
      config: resolvedConfig,
      context,
      onLog,
      onMeta: onAdapterMeta,
      authToken: authToken ?? undefined,
    });

    publishPhase(run.companyId, run.id, run.agentId, "processing");

    const nextSessionState = resolveNextSessionState({
      codec: sessionCodec,
      adapterResult,
      previousParams: previousSessionParams,
      previousDisplayId: runtimeForAdapter.sessionDisplayId,
      previousLegacySessionId: runtimeForAdapter.sessionId,
    });

    let outcome: "succeeded" | "failed" | "cancelled" | "timed_out";
    const latestRun = await getRun(db, run.id);
    if (latestRun?.status === "cancelled") {
      outcome = "cancelled";
    } else if (adapterResult.timedOut) {
      outcome = "timed_out";
    } else if ((adapterResult.exitCode ?? 0) === 0 && !adapterResult.errorMessage) {
      outcome = "succeeded";
    } else {
      outcome = "failed";
    }

    publishPhase(run.companyId, run.id, run.agentId, "persisting");

    let logSummary: { bytes: number; sha256?: string; compressed: boolean } | null = null;
    if (handle) {
      logSummary = await runLogStore.finalize(handle);
    }

    const status =
      outcome === "succeeded"
        ? "succeeded"
        : outcome === "cancelled"
          ? "cancelled"
          : outcome === "timed_out"
            ? "timed_out"
            : "failed";

    const usageJson =
      adapterResult.usage || adapterResult.costUsd != null
        ? ({
            ...(adapterResult.usage ?? {}),
            ...(adapterResult.costUsd != null ? { costUsd: adapterResult.costUsd } : {}),
            ...(adapterResult.billingType ? { billingType: adapterResult.billingType } : {}),
          } as Record<string, unknown>)
        : null;

    await setRunStatus(db, run.id, status, {
      finishedAt: new Date(),
      error:
        outcome === "succeeded"
          ? null
          : adapterResult.errorMessage ?? (outcome === "timed_out" ? "Timed out" : "Adapter failed"),
      errorCode:
        outcome === "succeeded"
          ? null
          : (adapterResult.errorCode ??
              (outcome === "timed_out" ? "timeout" : outcome === "cancelled" ? "cancelled" : "adapter_failed")),
      errorCategory:
        outcome === "succeeded"
          ? null
          : classifyRunError(
              adapterResult.errorCode ?? (outcome === "timed_out" ? "timeout" : outcome === "cancelled" ? "cancelled" : null),
              adapterResult.errorMessage ?? null,
            ),
      exitCode: adapterResult.exitCode,
      signal: adapterResult.signal,
      usageJson,
      resultJson: adapterResult.resultJson ?? null,
      sessionIdAfter: nextSessionState.displayId ?? nextSessionState.legacySessionId,
      stdoutExcerpt,
      stderrExcerpt,
      logBytes: logSummary?.bytes,
      logSha256: logSummary?.sha256,
      logCompressed: logSummary?.compressed ?? false,
    });

    await setWakeupStatus(db, run.wakeupRequestId, outcome === "succeeded" ? "completed" : status, {
      finishedAt: new Date(),
      error: adapterResult.errorMessage ?? null,
    });

    const finalizedRun = await getRun(db, run.id);
    if (finalizedRun) {
      await appendRunEvent(db, finalizedRun, seq++, {
        eventType: "lifecycle",
        stream: "system",
        level: outcome === "succeeded" ? "info" : "error",
        message: `run ${outcome}`,
        payload: { status, exitCode: adapterResult.exitCode },
      });
      await deps.releaseTaskExecutionAndPromote(finalizedRun);
    }

    if (finalizedRun) {
      await updateRuntimeState(db, agent, finalizedRun, adapterResult, {
        legacySessionId: nextSessionState.legacySessionId,
      });
      if (taskKey) {
        if (adapterResult.clearSession || (!nextSessionState.params && !nextSessionState.displayId)) {
          await clearTaskSessions(db, agent.companyId, agent.id, {
            taskKey,
            adapterType: agent.adapterType,
          });
        } else {
          await upsertTaskSession(db, {
            companyId: agent.companyId,
            agentId: agent.id,
            adapterType: agent.adapterType,
            taskKey,
            sessionParamsJson: nextSessionState.params,
            sessionDisplayId: nextSessionState.displayId,
            lastRunId: finalizedRun.id,
            lastError: outcome === "succeeded" ? null : (adapterResult.errorMessage ?? "run_failed"),
          });
        }
      }
    }

    publishPhase(run.companyId, run.id, run.agentId, "done");

    await _finalizeAgentStatus(db, agent.id, outcome);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown adapter failure";
    logger.error({ err, runId }, "heartbeat execution failed");

    let logSummary: { bytes: number; sha256?: string; compressed: boolean } | null = null;
    if (handle) {
      try {
        logSummary = await runLogStore.finalize(handle);
      } catch (finalizeErr) {
        logger.warn({ err: finalizeErr, runId }, "failed to finalize run log after error");
      }
    }

    const failedRun = await setRunStatus(db, run.id, "failed", {
      error: message,
      errorCode: "adapter_failed",
      errorCategory: classifyRunError(null, message),
      finishedAt: new Date(),
      stdoutExcerpt,
      stderrExcerpt,
      logBytes: logSummary?.bytes,
      logSha256: logSummary?.sha256,
      logCompressed: logSummary?.compressed ?? false,
    });
    await setWakeupStatus(db, run.wakeupRequestId, "failed", {
      finishedAt: new Date(),
      error: message,
    });

    if (failedRun) {
      await appendRunEvent(db, failedRun, seq++, {
        eventType: "error",
        stream: "system",
        level: "error",
        message,
      });
      await deps.releaseTaskExecutionAndPromote(failedRun);

      await updateRuntimeState(
        db,
        agent,
        failedRun,
        { exitCode: null, signal: null, timedOut: false, errorMessage: message } as AdapterExecutionResult,
        { legacySessionId: runtimeForAdapter.sessionId },
      );

      if (taskKey && (previousSessionParams || previousSessionDisplayId || taskSession)) {
        await upsertTaskSession(db, {
          companyId: agent.companyId,
          agentId: agent.id,
          adapterType: agent.adapterType,
          taskKey,
          sessionParamsJson: previousSessionParams,
          sessionDisplayId: previousSessionDisplayId,
          lastRunId: failedRun.id,
          lastError: message,
        });
      }
    }

    await _finalizeAgentStatus(db, agent.id, "failed");
  } finally {
    await deps.startNextQueuedRunForAgent(agent.id);
  }
}

async function _finalizeAgentStatus(
  db: Db,
  agentId: string,
  outcome: "succeeded" | "failed" | "cancelled" | "timed_out",
) {
  await finalizeAgentStatus(db, agentId, outcome, (id) => countRunningRunsForAgent(db, id));
}

import fs from "node:fs/promises";
import path from "node:path";
import { eq, and, asc } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, tasks, projectWorkspaces } from "@arkvo/db";
import { logger } from "../../middleware/logger.js";
import { resolveDefaultAgentWorkspaceDir } from "../../home-paths.js";
import {
  readNonEmptyString,
  getAdapterSessionCodec,
  normalizeSessionParams,
  truncateDisplayId,
  REPO_ONLY_CWD_SENTINEL,
} from "./types.js";
import { getRuntimeState, getTaskSession } from "./queries.js";

// ---------------------------------------------------------------------------
// Exported types
// ---------------------------------------------------------------------------

export type ResolvedWorkspaceForRun = {
  cwd: string;
  source: "project_primary" | "task_session" | "agent_home";
  projectId: string | null;
  workspaceId: string | null;
  repoUrl: string | null;
  repoRef: string | null;
  workspaceHints: Array<{
    workspaceId: string;
    cwd: string | null;
    repoUrl: string | null;
    repoRef: string | null;
  }>;
  warnings: string[];
};

// ---------------------------------------------------------------------------
// Exported pure helpers (also used by tests)
// ---------------------------------------------------------------------------

export function resolveRuntimeSessionParamsForWorkspace(input: {
  agentId: string;
  previousSessionParams: Record<string, unknown> | null;
  resolvedWorkspace: ResolvedWorkspaceForRun;
}) {
  const { agentId, previousSessionParams, resolvedWorkspace } = input;
  const previousSessionId = readNonEmptyString(previousSessionParams?.sessionId);
  const previousCwd = readNonEmptyString(previousSessionParams?.cwd);
  if (!previousSessionId || !previousCwd) {
    return { sessionParams: previousSessionParams, warning: null as string | null };
  }
  if (resolvedWorkspace.source !== "project_primary") {
    return { sessionParams: previousSessionParams, warning: null as string | null };
  }
  const projectCwd = readNonEmptyString(resolvedWorkspace.cwd);
  if (!projectCwd) {
    return { sessionParams: previousSessionParams, warning: null as string | null };
  }
  const fallbackAgentHomeCwd = resolveDefaultAgentWorkspaceDir(agentId);
  if (path.resolve(previousCwd) !== path.resolve(fallbackAgentHomeCwd)) {
    return { sessionParams: previousSessionParams, warning: null as string | null };
  }
  if (path.resolve(projectCwd) === path.resolve(previousCwd)) {
    return { sessionParams: previousSessionParams, warning: null as string | null };
  }
  const previousWorkspaceId = readNonEmptyString(previousSessionParams?.workspaceId);
  if (
    previousWorkspaceId &&
    resolvedWorkspace.workspaceId &&
    previousWorkspaceId !== resolvedWorkspace.workspaceId
  ) {
    return { sessionParams: previousSessionParams, warning: null as string | null };
  }

  const migratedSessionParams: Record<string, unknown> = {
    ...(previousSessionParams ?? {}),
    cwd: projectCwd,
  };
  if (resolvedWorkspace.workspaceId) migratedSessionParams.workspaceId = resolvedWorkspace.workspaceId;
  if (resolvedWorkspace.repoUrl) migratedSessionParams.repoUrl = resolvedWorkspace.repoUrl;
  if (resolvedWorkspace.repoRef) migratedSessionParams.repoRef = resolvedWorkspace.repoRef;

  return {
    sessionParams: migratedSessionParams,
    warning:
      `Project workspace "${projectCwd}" is now available. ` +
      `Attempting to resume session "${previousSessionId}" that was previously saved in fallback workspace "${previousCwd}".`,
  };
}

export function shouldResetTaskSessionForWake(
  contextSnapshot: Record<string, unknown> | null | undefined,
): boolean {
  const wakeReason = readNonEmptyString(contextSnapshot?.wakeReason);
  if (wakeReason === "task_assigned") return true;

  const wakeSource = readNonEmptyString(contextSnapshot?.wakeSource);
  if (wakeSource === "timer") return true;

  const wakeTriggerDetail = readNonEmptyString(contextSnapshot?.wakeTriggerDetail);
  return wakeSource === "on_demand" && wakeTriggerDetail === "manual";
}

export function describeSessionResetReason(
  contextSnapshot: Record<string, unknown> | null | undefined,
): string | null {
  const wakeReason = readNonEmptyString(contextSnapshot?.wakeReason);
  if (wakeReason === "task_assigned") return "wake reason is task_assigned";

  const wakeSource = readNonEmptyString(contextSnapshot?.wakeSource);
  if (wakeSource === "timer") return "wake source is timer";

  const wakeTriggerDetail = readNonEmptyString(contextSnapshot?.wakeTriggerDetail);
  if (wakeSource === "on_demand" && wakeTriggerDetail === "manual") {
    return "this is a manual invoke";
  }
  return null;
}

// ---------------------------------------------------------------------------
// DB-bound workspace resolution
// ---------------------------------------------------------------------------

export async function resolveWorkspaceForRun(
  db: Db,
  agent: typeof agents.$inferSelect,
  context: Record<string, unknown>,
  previousSessionParams: Record<string, unknown> | null,
  opts?: { useProjectWorkspace?: boolean | null },
): Promise<ResolvedWorkspaceForRun> {
  const taskId = readNonEmptyString(context.taskId);
  const contextProjectId = readNonEmptyString(context.projectId);
  const taskProjectId = taskId
    ? await db
        .select({ projectId: tasks.projectId })
        .from(tasks)
        .where(and(eq(tasks.id, taskId), eq(tasks.companyId, agent.companyId)))
        .then((rows) => rows[0]?.projectId ?? null)
    : null;
  const resolvedProjectId = taskProjectId ?? contextProjectId;
  const useProjectWorkspace = opts?.useProjectWorkspace !== false;
  const workspaceProjectId = useProjectWorkspace ? resolvedProjectId : null;

  const projectWorkspaceRows = workspaceProjectId
    ? await db
        .select()
        .from(projectWorkspaces)
        .where(
          and(
            eq(projectWorkspaces.companyId, agent.companyId),
            eq(projectWorkspaces.projectId, workspaceProjectId),
          ),
        )
        .orderBy(asc(projectWorkspaces.createdAt), asc(projectWorkspaces.id))
    : [];

  const workspaceHints = projectWorkspaceRows.map((workspace) => ({
    workspaceId: workspace.id,
    cwd: readNonEmptyString(workspace.cwd),
    repoUrl: readNonEmptyString(workspace.repoUrl),
    repoRef: readNonEmptyString(workspace.repoRef),
  }));

  if (projectWorkspaceRows.length > 0) {
    const missingProjectCwds: string[] = [];
    let hasConfiguredProjectCwd = false;
    for (const workspace of projectWorkspaceRows) {
      const projectCwd = readNonEmptyString(workspace.cwd);
      if (!projectCwd || projectCwd === REPO_ONLY_CWD_SENTINEL) {
        continue;
      }
      hasConfiguredProjectCwd = true;
      const projectCwdExists = await fs
        .stat(projectCwd)
        .then((stats) => stats.isDirectory())
        .catch(() => false);
      if (projectCwdExists) {
        return {
          cwd: projectCwd,
          source: "project_primary" as const,
          projectId: resolvedProjectId,
          workspaceId: workspace.id,
          repoUrl: workspace.repoUrl,
          repoRef: workspace.repoRef,
          workspaceHints,
          warnings: [],
        };
      }
      missingProjectCwds.push(projectCwd);
    }

    const fallbackCwd = resolveDefaultAgentWorkspaceDir(agent.id);
    try {
      await fs.mkdir(fallbackCwd, { recursive: true });
    } catch (mkdirErr) {
      logger.warn({ err: mkdirErr, path: fallbackCwd, agentId: agent.id }, "Failed to create fallback agent workspace directory");
      // Re-throw: if we can't create the final fallback, the run cannot proceed safely
      throw new Error(`Cannot create workspace directory "${fallbackCwd}": ${mkdirErr instanceof Error ? mkdirErr.message : String(mkdirErr)}`);
    }
    const warnings: string[] = [];
    if (missingProjectCwds.length > 0) {
      const firstMissing = missingProjectCwds[0];
      const extraMissingCount = Math.max(0, missingProjectCwds.length - 1);
      warnings.push(
        extraMissingCount > 0
          ? `Project workspace path "${firstMissing}" and ${extraMissingCount} other configured path(s) are not available yet. Using fallback workspace "${fallbackCwd}" for this run.`
          : `Project workspace path "${firstMissing}" is not available yet. Using fallback workspace "${fallbackCwd}" for this run.`,
      );
    } else if (!hasConfiguredProjectCwd) {
      warnings.push(
        `Project workspace has no local cwd configured. Using fallback workspace "${fallbackCwd}" for this run.`,
      );
    }
    return {
      cwd: fallbackCwd,
      source: "project_primary" as const,
      projectId: resolvedProjectId,
      workspaceId: projectWorkspaceRows[0]?.id ?? null,
      repoUrl: projectWorkspaceRows[0]?.repoUrl ?? null,
      repoRef: projectWorkspaceRows[0]?.repoRef ?? null,
      workspaceHints,
      warnings,
    };
  }

  const sessionCwd = readNonEmptyString(previousSessionParams?.cwd);
  if (sessionCwd) {
    const sessionCwdExists = await fs
      .stat(sessionCwd)
      .then((stats) => stats.isDirectory())
      .catch(() => false);
    if (sessionCwdExists) {
      return {
        cwd: sessionCwd,
        source: "task_session" as const,
        projectId: resolvedProjectId,
        workspaceId: readNonEmptyString(previousSessionParams?.workspaceId),
        repoUrl: readNonEmptyString(previousSessionParams?.repoUrl),
        repoRef: readNonEmptyString(previousSessionParams?.repoRef),
        workspaceHints,
        warnings: [],
      };
    }
  }

  const cwd = resolveDefaultAgentWorkspaceDir(agent.id);
  try {
    await fs.mkdir(cwd, { recursive: true });
  } catch (mkdirErr) {
    logger.warn({ err: mkdirErr, path: cwd, agentId: agent.id }, "Failed to create agent workspace directory");
    throw new Error(`Cannot create workspace directory "${cwd}": ${mkdirErr instanceof Error ? mkdirErr.message : String(mkdirErr)}`);
  }
  const warnings: string[] = [];
  if (sessionCwd) {
    warnings.push(
      `Saved session workspace "${sessionCwd}" is not available. Using fallback workspace "${cwd}" for this run.`,
    );
  } else if (resolvedProjectId) {
    warnings.push(
      `No project workspace directory is currently available for this task. Using fallback workspace "${cwd}" for this run.`,
    );
  } else {
    warnings.push(
      `No project or prior session workspace was available. Using fallback workspace "${cwd}" for this run.`,
    );
  }
  return {
    cwd,
    source: "agent_home" as const,
    projectId: resolvedProjectId,
    workspaceId: null,
    repoUrl: null,
    repoRef: null,
    workspaceHints,
    warnings,
  };
}

export async function resolveSessionBeforeForWakeup(
  db: Db,
  agent: typeof agents.$inferSelect,
  taskKey: string | null,
): Promise<string | null> {
  if (taskKey) {
    const codec = getAdapterSessionCodec(agent.adapterType);
    const existingTaskSession = await getTaskSession(
      db,
      agent.companyId,
      agent.id,
      agent.adapterType,
      taskKey,
    );
    const parsedParams = normalizeSessionParams(
      codec.deserialize(existingTaskSession?.sessionParamsJson ?? null),
    );
    return truncateDisplayId(
      existingTaskSession?.sessionDisplayId ??
        (codec.getDisplayId ? codec.getDisplayId(parsedParams) : null) ??
        readNonEmptyString(parsedParams?.sessionId),
    );
  }

  const runtimeForRun = await getRuntimeState(db, agent.id);
  return runtimeForRun?.sessionId ?? null;
}

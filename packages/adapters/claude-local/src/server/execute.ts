import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { AdapterExecutionContext, AdapterExecutionResult } from "@arkvo/adapter-utils";
import type { RunProcessResult } from "@arkvo/adapter-utils/server-utils";
import {
  asString,
  asNumber,
  asBoolean,
  asStringArray,
  parseObject,
  parseJson,
  buildArkvoEnv,
  redactEnvForLogs,
  ensureAbsoluteDirectory,
  ensureCommandResolvable,
  ensurePathInEnv,
  renderTemplate,
  runChildProcess,
} from "@arkvo/adapter-utils/server-utils";
import {
  parseClaudeStreamJson,
  describeClaudeFailure,
  detectClaudeLoginRequired,
  isClaudeMaxTurnsResult,
  isClaudeUnknownSessionError,
} from "./parse.js";

const __moduleDir = path.dirname(fileURLToPath(import.meta.url));
const ARKVO_SKILLS_CANDIDATES = [
  ...(process.env.ARKVO_SKILLS_DIR ? [process.env.ARKVO_SKILLS_DIR] : []),
  path.resolve(__moduleDir, "../../skills"),         // published: <pkg>/dist/server/ -> <pkg>/skills/
  path.resolve(__moduleDir, "../../../../../skills"), // dev: src/server/ -> repo root/skills/
];

async function resolveArkvoSkillsDir(): Promise<string | null> {
  for (const candidate of ARKVO_SKILLS_CANDIDATES) {
    const isDir = await fs.stat(candidate).then((s) => s.isDirectory()).catch(() => false);
    if (isDir) return candidate;
  }
  return null;
}

/**
 * Install skills into the agent's cwd so Claude Code auto-discovers them
 * (`.claude/skills/` in the working directory is auto-loaded into system prompt).
 * Returns install metadata so cleanup can avoid removing preexisting folders.
 */
type InstalledSkills = {
  slugs: string[];
  createdClaudeDir: boolean;
  createdSkillsDir: boolean;
};

async function installSkillsIntoCwd(
  cwd: string,
  hotLoadedSkills?: Array<{ slug: string; name: string; content: string }>,
): Promise<InstalledSkills> {
  const claudeDir = path.join(cwd, ".claude");
  const target = path.join(claudeDir, "skills");
  const claudeDirExists = await fs.stat(claudeDir).then((s) => s.isDirectory()).catch(() => false);
  const skillsDirExists = await fs.stat(target).then((s) => s.isDirectory()).catch(() => false);
  await fs.mkdir(target, { recursive: true });
  const installedSlugs: string[] = [];

  // Ensure .claude/settings.local.json allows the tools we need for agent runs.
  // Merge with existing config instead of overwriting.
  const settingsPath = path.join(cwd, ".claude", "settings.local.json");
  const requiredAllows = ["Bash(*)", "Read(*)", "Glob(*)"];
  const settingsExists = await fs.stat(settingsPath).then(() => true).catch(() => false);
  if (!settingsExists) {
    await fs.writeFile(
      settingsPath,
      JSON.stringify({ permissions: { allow: requiredAllows } }, null, 2),
      "utf-8",
    );
  } else {
    try {
      const raw = await fs.readFile(settingsPath, "utf-8");
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const permissions =
        typeof parsed.permissions === "object" && parsed.permissions !== null
          ? (parsed.permissions as Record<string, unknown>)
          : {};
      const allow = Array.isArray(permissions.allow) ? permissions.allow : [];
      const allowSet = new Set<string>(allow.filter((value) => typeof value === "string"));
      let changed = false;
      for (const entry of requiredAllows) {
        if (!allowSet.has(entry)) {
          allowSet.add(entry);
          changed = true;
        }
      }
      if (changed) {
        const next = {
          ...parsed,
          permissions: {
            ...permissions,
            allow: [...allowSet],
          },
        };
        await fs.writeFile(settingsPath, JSON.stringify(next, null, 2), "utf-8");
      }
    } catch {
      // If settings are unreadable, leave them alone.
    }
  }

  // Ensure workspace has a git repo so Claude Code can identify the project root
  // and discover .claude/settings.local.json (without .git/, it falls back to global settings)
  const gitDir = path.join(cwd, ".git");
  const hasGit = await fs.stat(gitDir).then((s) => s.isDirectory()).catch(() => false);
  if (!hasGit) {
    try {
      execFileSync("git", ["init"], { cwd, stdio: "ignore" });
    } catch {
      // git not available — skip; settings may not be discovered
    }
  }

  // Copy repo-bundled skills
  const skillsDir = await resolveArkvoSkillsDir();
  if (skillsDir) {
    const entries = await fs.readdir(skillsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const src = path.join(skillsDir, entry.name);
        const dest = path.join(target, entry.name);
        const destExists = await fs.stat(dest).then((s) => s.isDirectory()).catch(() => false);
        if (!destExists) {
          await fs.cp(src, dest, { recursive: true });
          installedSlugs.push(entry.name);
        }
      }
    }
  }

  // Write hot-loaded skills from DB as SKILL.md files
  if (hotLoadedSkills && hotLoadedSkills.length > 0) {
    for (const skill of hotLoadedSkills) {
      const skillDir = path.join(target, skill.slug);
      const destExists = await fs.stat(skillDir).then((s) => s.isDirectory()).catch(() => false);
      if (!destExists) {
        await fs.mkdir(skillDir, { recursive: true });
        await fs.writeFile(path.join(skillDir, "SKILL.md"), skill.content, "utf-8");
        installedSlugs.push(skill.slug);
      }
    }
  }

  return {
    slugs: installedSlugs,
    createdClaudeDir: !claudeDirExists,
    createdSkillsDir: !skillsDirExists,
  };
}

/**
 * Remove skills that were installed into the agent's cwd.
 */
async function cleanupInstalledSkills(cwd: string, installed: InstalledSkills): Promise<void> {
  const claudeDir = path.join(cwd, ".claude");
  const target = path.join(claudeDir, "skills");
  for (const slug of installed.slugs) {
    await fs.rm(path.join(target, slug), { recursive: true, force: true }).catch(() => {});
  }
  if (installed.createdSkillsDir) {
    const remaining = await fs.readdir(target).catch(() => [] as string[]);
    if (remaining.length === 0) {
      await fs.rm(target, { recursive: true, force: true }).catch(() => {});
    }
  }
  if (installed.createdClaudeDir) {
    const remaining = await fs.readdir(claudeDir).catch(() => [] as string[]);
    if (remaining.length === 0) {
      await fs.rm(claudeDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

interface ClaudeExecutionInput {
  runId: string;
  agent: AdapterExecutionContext["agent"];
  config: Record<string, unknown>;
  context: Record<string, unknown>;
  authToken?: string;
}

interface ClaudeRuntimeConfig {
  command: string;
  cwd: string;
  workspaceId: string | null;
  workspaceRepoUrl: string | null;
  workspaceRepoRef: string | null;
  env: Record<string, string>;
  timeoutSec: number;
  graceSec: number;
  extraArgs: string[];
}

function buildLoginResult(input: {
  proc: RunProcessResult;
  loginUrl: string | null;
}) {
  return {
    exitCode: input.proc.exitCode,
    signal: input.proc.signal,
    timedOut: input.proc.timedOut,
    stdout: input.proc.stdout,
    stderr: input.proc.stderr,
    loginUrl: input.loginUrl,
  };
}

function hasNonEmptyEnvValue(env: Record<string, string>, key: string): boolean {
  const raw = env[key];
  return typeof raw === "string" && raw.trim().length > 0;
}

function resolveClaudeBillingType(env: Record<string, string>): "api" | "subscription" {
  // Claude uses API-key auth when ANTHROPIC_API_KEY is present; otherwise rely on local login/session auth.
  return hasNonEmptyEnvValue(env, "ANTHROPIC_API_KEY") ? "api" : "subscription";
}

async function buildClaudeRuntimeConfig(input: ClaudeExecutionInput): Promise<ClaudeRuntimeConfig> {
  const { runId, agent, config, context, authToken } = input;

  const command = asString(config.command, "claude");
  const workspaceContext = parseObject(context.arkvoWorkspace);
  const workspaceCwd = asString(workspaceContext.cwd, "");
  const workspaceSource = asString(workspaceContext.source, "");
  const workspaceId = asString(workspaceContext.workspaceId, "") || null;
  const workspaceRepoUrl = asString(workspaceContext.repoUrl, "") || null;
  const workspaceRepoRef = asString(workspaceContext.repoRef, "") || null;
  const workspaceHints = Array.isArray(context.arkvoWorkspaces)
    ? context.arkvoWorkspaces.filter(
        (value): value is Record<string, unknown> => typeof value === "object" && value !== null,
      )
    : [];
  const configuredCwd = asString(config.cwd, "");
  const useConfiguredInsteadOfAgentHome = workspaceSource === "agent_home" && configuredCwd.length > 0;
  const effectiveWorkspaceCwd = useConfiguredInsteadOfAgentHome ? "" : workspaceCwd;
  const cwd = effectiveWorkspaceCwd || configuredCwd || process.cwd();
  await ensureAbsoluteDirectory(cwd, { createIfMissing: true });

  const envConfig = parseObject(config.env);
  const hasExplicitApiKey =
    typeof envConfig.ARKVO_API_KEY === "string" && envConfig.ARKVO_API_KEY.trim().length > 0;
  const env: Record<string, string> = { ...buildArkvoEnv(agent) };
  env.ARKVO_RUN_ID = runId;

  const wakeTaskId =
    (typeof context.taskId === "string" && context.taskId.trim().length > 0 && context.taskId.trim()) ||
    null;
  const wakeReason =
    typeof context.wakeReason === "string" && context.wakeReason.trim().length > 0
      ? context.wakeReason.trim()
      : null;
  const wakeCommentId =
    (typeof context.wakeCommentId === "string" && context.wakeCommentId.trim().length > 0 && context.wakeCommentId.trim()) ||
    (typeof context.commentId === "string" && context.commentId.trim().length > 0 && context.commentId.trim()) ||
    null;
  const approvalId =
    typeof context.approvalId === "string" && context.approvalId.trim().length > 0
      ? context.approvalId.trim()
      : null;
  const approvalStatus =
    typeof context.approvalStatus === "string" && context.approvalStatus.trim().length > 0
      ? context.approvalStatus.trim()
      : null;
  const linkedTaskIds = Array.isArray(context.taskIds)
    ? context.taskIds.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : [];

  if (wakeTaskId) {
    env.ARKVO_TASK_ID = wakeTaskId;
  }
  if (wakeReason) {
    env.ARKVO_WAKE_REASON = wakeReason;
  }
  if (wakeCommentId) {
    env.ARKVO_WAKE_COMMENT_ID = wakeCommentId;
  }
  if (approvalId) {
    env.ARKVO_APPROVAL_ID = approvalId;
  }
  if (approvalStatus) {
    env.ARKVO_APPROVAL_STATUS = approvalStatus;
  }
  if (linkedTaskIds.length > 0) {
    env.ARKVO_LINKED_TASK_IDS = linkedTaskIds.join(",");
  }
  if (effectiveWorkspaceCwd) {
    env.ARKVO_WORKSPACE_CWD = effectiveWorkspaceCwd;
  }
  if (workspaceSource) {
    env.ARKVO_WORKSPACE_SOURCE = workspaceSource;
  }
  if (workspaceId) {
    env.ARKVO_WORKSPACE_ID = workspaceId;
  }
  if (workspaceRepoUrl) {
    env.ARKVO_WORKSPACE_REPO_URL = workspaceRepoUrl;
  }
  if (workspaceRepoRef) {
    env.ARKVO_WORKSPACE_REPO_REF = workspaceRepoRef;
  }
  if (workspaceHints.length > 0) {
    env.ARKVO_WORKSPACES_JSON = JSON.stringify(workspaceHints);
  }

  for (const [key, value] of Object.entries(envConfig)) {
    if (typeof value === "string") env[key] = value;
  }

  if (!hasExplicitApiKey && authToken) {
    env.ARKVO_API_KEY = authToken;
  }

  const runtimeEnv = ensurePathInEnv({ ...process.env, ...env });
  await ensureCommandResolvable(command, cwd, runtimeEnv);

  const timeoutSec = asNumber(config.timeoutSec, 0);
  const graceSec = asNumber(config.graceSec, 20);
  const extraArgs = (() => {
    const fromExtraArgs = asStringArray(config.extraArgs);
    if (fromExtraArgs.length > 0) return fromExtraArgs;
    return asStringArray(config.args);
  })();

  return {
    command,
    cwd,
    workspaceId,
    workspaceRepoUrl,
    workspaceRepoRef,
    env,
    timeoutSec,
    graceSec,
    extraArgs,
  };
}

export async function runClaudeLogin(input: {
  runId: string;
  agent: AdapterExecutionContext["agent"];
  config: Record<string, unknown>;
  context?: Record<string, unknown>;
  authToken?: string;
  onLog?: (stream: "stdout" | "stderr", chunk: string) => Promise<void>;
}) {
  const onLog = input.onLog ?? (async () => {});
  const runtime = await buildClaudeRuntimeConfig({
    runId: input.runId,
    agent: input.agent,
    config: input.config,
    context: input.context ?? {},
    authToken: input.authToken,
  });

  const proc = await runChildProcess(input.runId, runtime.command, ["login"], {
    cwd: runtime.cwd,
    env: runtime.env,
    timeoutSec: runtime.timeoutSec,
    graceSec: runtime.graceSec,
    onLog,
  });

  const loginMeta = detectClaudeLoginRequired({
    parsed: null,
    stdout: proc.stdout,
    stderr: proc.stderr,
  });

  return buildLoginResult({
    proc,
    loginUrl: loginMeta.loginUrl,
  });
}

export async function execute(ctx: AdapterExecutionContext): Promise<AdapterExecutionResult> {
  const { runId, agent, runtime, config, context, onLog, onMeta, authToken } = ctx;

  const promptTemplate = asString(
    config.promptTemplate,
    "You are agent {{agent.id}} ({{agent.name}}). Continue your Arkvo work.",
  );
  const model = asString(config.model, "");
  const effort = asString(config.effort, "");
  const chrome = asBoolean(config.chrome, false);
  const maxTurns = asNumber(config.maxTurnsPerRun, 0);
  const dangerouslySkipPermissions = asBoolean(config.dangerouslySkipPermissions, false);
  const instructionsFilePath = asString(config.instructionsFilePath, "").trim();
  const instructionsFileDir = instructionsFilePath ? `${path.dirname(instructionsFilePath)}/` : "";
  const commandNotes = instructionsFilePath
    ? [
        `Injected agent instructions via --append-system-prompt-file ${instructionsFilePath} (with path directive appended)`,
      ]
    : [];

  const runtimeConfig = await buildClaudeRuntimeConfig({
    runId,
    agent,
    config,
    context,
    authToken,
  });
  const {
    command,
    cwd,
    workspaceId,
    workspaceRepoUrl,
    workspaceRepoRef,
    env,
    timeoutSec,
    graceSec,
    extraArgs,
  } = runtimeConfig;
  const billingType = resolveClaudeBillingType(env);

  // Extract hot-loaded skills from context (injected by heartbeat executor)
  const hotLoadedSkills = Array.isArray(context.arkvoSkills)
    ? (context.arkvoSkills as Array<{ slug: string; name: string; content: string }>)
    : undefined;

  // Install skills directly into the agent's cwd so Claude Code auto-discovers
  // them (--add-dir only makes files readable, it doesn't trigger skill loading).
  const installedSkills = await installSkillsIntoCwd(cwd, hotLoadedSkills);

  // Temp dir for auxiliary files (e.g. combined instructions file)
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "arkvo-run-"));

  // When instructionsFilePath is configured, create a combined temp file that
  // includes both the file content and the path directive, so we only need
  // --append-system-prompt-file (Claude CLI forbids using both flags together).
  let effectiveInstructionsFilePath = instructionsFilePath;
  if (instructionsFilePath) {
    const instructionsContent = await fs.readFile(instructionsFilePath, "utf-8");
    const pathDirective = `\nThe above agent instructions were loaded from ${instructionsFilePath}. Resolve any relative file references from ${instructionsFileDir}.`;
    const combinedPath = path.join(tmpDir, "agent-instructions.md");
    await fs.writeFile(combinedPath, instructionsContent + pathDirective, "utf-8");
    effectiveInstructionsFilePath = combinedPath;
  }

  const runtimeSessionParams = parseObject(runtime.sessionParams);
  const runtimeSessionId = asString(runtimeSessionParams.sessionId, runtime.sessionId ?? "");
  const runtimeSessionCwd = asString(runtimeSessionParams.cwd, "");
  const canResumeSession =
    runtimeSessionId.length > 0 &&
    (runtimeSessionCwd.length === 0 || path.resolve(runtimeSessionCwd) === path.resolve(cwd));
  const sessionId = canResumeSession ? runtimeSessionId : null;
  if (runtimeSessionId && !canResumeSession) {
    await onLog(
      "stderr",
      `[arkvo] Claude session "${runtimeSessionId}" was saved for cwd "${runtimeSessionCwd}" and will not be resumed in "${cwd}".\n`,
    );
  }
  const prompt = renderTemplate(promptTemplate, {
    agentId: agent.id,
    companyId: agent.companyId,
    runId,
    company: { id: agent.companyId },
    agent,
    run: { id: runId, source: "on_demand" },
    context,
  });

  const buildClaudeArgs = (resumeSessionId: string | null) => {
    const args = ["--print", "-", "--output-format", "stream-json", "--verbose"];
    if (resumeSessionId) args.push("--resume", resumeSessionId);
    if (dangerouslySkipPermissions) {
      args.push("--dangerously-skip-permissions");
    } else {
      // Load the workspace settings file directly via --settings so Claude Code
      // picks up permissions (e.g. Bash(*)) without relying on project-root discovery.
      // Also pass tool names via --allowedTools without parentheses to avoid
      // Windows cmd.exe escaping issues with Bash(*).
      const wsSettings = path.join(cwd, ".claude", "settings.local.json");
      args.push("--settings", wsSettings);
      args.push("--allowedTools", "Bash", "Read", "Write", "Edit", "Glob", "Grep", "WebFetch", "WebSearch");
    }
    if (chrome) args.push("--chrome");
    if (model) args.push("--model", model);
    if (effort) args.push("--effort", effort);
    if (maxTurns > 0) args.push("--max-turns", String(maxTurns));
    if (effectiveInstructionsFilePath) {
      args.push("--append-system-prompt-file", effectiveInstructionsFilePath);
    }
    if (tmpDir) args.push("--add-dir", tmpDir);
    if (extraArgs.length > 0) args.push(...extraArgs);
    return args;
  };

  const parseFallbackErrorMessage = (proc: RunProcessResult) => {
    const stderrLine =
      proc.stderr
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) ?? "";

    if ((proc.exitCode ?? 0) === 0) {
      return "Failed to parse claude JSON output";
    }

    return stderrLine
      ? `Claude exited with code ${proc.exitCode ?? -1}: ${stderrLine}`
      : `Claude exited with code ${proc.exitCode ?? -1}`;
  };

  const runAttempt = async (resumeSessionId: string | null) => {
    const args = buildClaudeArgs(resumeSessionId);
    if (onMeta) {
      await onMeta({
        adapterType: "claude_local",
        command,
        cwd,
        commandArgs: args,
        commandNotes,
        env: redactEnvForLogs(env),
        prompt,
        context,
      });
    }

    const proc = await runChildProcess(runId, command, args, {
      cwd,
      env,
      stdin: prompt,
      timeoutSec,
      graceSec,
      onLog,
    });

    const parsedStream = parseClaudeStreamJson(proc.stdout);
    const parsed = parsedStream.resultJson ?? parseJson(proc.stdout);
    return { proc, parsedStream, parsed };
  };

  const toAdapterResult = (
    attempt: {
      proc: RunProcessResult;
      parsedStream: ReturnType<typeof parseClaudeStreamJson>;
      parsed: Record<string, unknown> | null;
    },
    opts: { fallbackSessionId: string | null; clearSessionOnMissingSession?: boolean },
  ): AdapterExecutionResult => {
    const { proc, parsedStream, parsed } = attempt;
    const loginMeta = detectClaudeLoginRequired({
      parsed,
      stdout: proc.stdout,
      stderr: proc.stderr,
    });
    const errorMeta =
      loginMeta.loginUrl != null
        ? {
            loginUrl: loginMeta.loginUrl,
          }
        : undefined;

    if (proc.timedOut) {
      return {
        exitCode: proc.exitCode,
        signal: proc.signal,
        timedOut: true,
        errorMessage: `Timed out after ${timeoutSec}s`,
        errorCode: "timeout",
        errorMeta,
        clearSession: Boolean(opts.clearSessionOnMissingSession),
      };
    }

    if (!parsed) {
      return {
        exitCode: proc.exitCode,
        signal: proc.signal,
        timedOut: false,
        errorMessage: parseFallbackErrorMessage(proc),
        errorCode: loginMeta.requiresLogin ? "claude_auth_required" : null,
        errorMeta,
        resultJson: {
          stdout: proc.stdout,
          stderr: proc.stderr,
        },
        clearSession: Boolean(opts.clearSessionOnMissingSession),
      };
    }

    const usage =
      parsedStream.usage ??
      (() => {
        const usageObj = parseObject(parsed.usage);
        return {
          inputTokens: asNumber(usageObj.input_tokens, 0),
          cachedInputTokens: asNumber(usageObj.cache_read_input_tokens, 0),
          outputTokens: asNumber(usageObj.output_tokens, 0),
        };
      })();

    const resolvedSessionId =
      parsedStream.sessionId ??
      (asString(parsed.session_id, opts.fallbackSessionId ?? "") || opts.fallbackSessionId);
    const resolvedSessionParams = resolvedSessionId
      ? ({
        sessionId: resolvedSessionId,
        cwd,
        ...(workspaceId ? { workspaceId } : {}),
        ...(workspaceRepoUrl ? { repoUrl: workspaceRepoUrl } : {}),
        ...(workspaceRepoRef ? { repoRef: workspaceRepoRef } : {}),
      } as Record<string, unknown>)
      : null;
    const clearSessionForMaxTurns = isClaudeMaxTurnsResult(parsed);

    return {
      exitCode: proc.exitCode,
      signal: proc.signal,
      timedOut: false,
      errorMessage:
        (proc.exitCode ?? 0) === 0
          ? null
          : describeClaudeFailure(parsed) ?? `Claude exited with code ${proc.exitCode ?? -1}`,
      errorCode: loginMeta.requiresLogin ? "claude_auth_required" : null,
      errorMeta,
      usage,
      sessionId: resolvedSessionId,
      sessionParams: resolvedSessionParams,
      sessionDisplayId: resolvedSessionId,
      provider: "anthropic",
      model: parsedStream.model || asString(parsed.model, model),
      billingType,
      costUsd: parsedStream.costUsd ?? asNumber(parsed.total_cost_usd, 0),
      resultJson: parsed,
      summary: parsedStream.summary || asString(parsed.result, ""),
      clearSession: clearSessionForMaxTurns || Boolean(opts.clearSessionOnMissingSession && !resolvedSessionId),
    };
  };

  try {
    const initial = await runAttempt(sessionId ?? null);
    if (
      sessionId &&
      !initial.proc.timedOut &&
      (initial.proc.exitCode ?? 0) !== 0 &&
      initial.parsed &&
      isClaudeUnknownSessionError(initial.parsed)
    ) {
      await onLog(
        "stderr",
        `[arkvo] Claude resume session "${sessionId}" is unavailable; retrying with a fresh session.\n`,
      );
      const retry = await runAttempt(null);
      return toAdapterResult(retry, { fallbackSessionId: null, clearSessionOnMissingSession: true });
    }

    return toAdapterResult(initial, { fallbackSessionId: runtimeSessionId || runtime.sessionId });
  } finally {
    await cleanupInstalledSkills(cwd, installedSkills);
    fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  }
}

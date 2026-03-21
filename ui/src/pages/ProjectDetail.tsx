import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { useParams, useNavigate, useLocation, Navigate } from "@/lib/router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { PROJECT_COLORS, isUuidLike } from "@arkvo/shared";
import type { Task } from "@arkvo/shared";
import { projectsApi } from "../api/projects";
import type { FileEntry, FileContent } from "../api/projects";
import { tasksApi } from "../api/tasks";
import { agentsApi } from "../api/agents";
import { heartbeatsApi } from "../api/heartbeats";
import { assetsApi } from "../api/assets";
import { costsApi } from "../api/costs";
import { usePanel } from "../context/PanelContext";
import { useCompany } from "../context/CompanyContext";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { useToast } from "../context/ToastContext";
import { queryKeys } from "../lib/queryKeys";
import { ProjectProperties } from "../components/ProjectProperties";
import { MarkdownBody } from "../components/MarkdownBody";
import { InlineEditor } from "../components/InlineEditor";
import { StatusBadge } from "../components/StatusBadge";
import { TasksList } from "../components/TasksList";
import { PageSkeleton } from "../components/PageSkeleton";
import { projectRouteRef, cn } from "../lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  SlidersHorizontal,
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  FileText,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  ArrowLeft,
  X,
  DollarSign,
  PauseCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";

/* ── Top-level tab types ── */

type ProjectTab = "overview" | "list" | "files";

function resolveProjectTab(pathname: string, projectId: string): ProjectTab | null {
  const segments = pathname.split("/").filter(Boolean);
  const projectsIdx = segments.indexOf("projects");
  if (projectsIdx === -1 || segments[projectsIdx + 1] !== projectId) return null;
  const tab = segments[projectsIdx + 2];
  if (tab === "overview") return "overview";
  if (tab === "tasks") return "list";
  if (tab === "files") return "files";
  return null;
}

/* ── Task status helpers ── */

type StatusKey = "backlog" | "todo" | "in_progress" | "in_review" | "done" | "blocked" | "cancelled";

const STATUS_CONFIG: Record<StatusKey, { i18nKey: string; color: string }> = {
  backlog: { i18nKey: "projects.tasksBacklog", color: "bg-muted-foreground/20" },
  todo: { i18nKey: "projects.tasksTodo", color: "bg-blue-500/20" },
  in_progress: { i18nKey: "projects.tasksInProgress", color: "bg-amber-500/20" },
  in_review: { i18nKey: "projects.tasksInReview", color: "bg-purple-500/20" },
  done: { i18nKey: "projects.tasksDone", color: "bg-emerald-500/20" },
  blocked: { i18nKey: "projects.tasksBlocked", color: "bg-red-500/20" },
  cancelled: { i18nKey: "projects.tasksCancelled", color: "bg-muted-foreground/10" },
};

/* ── Enhanced Overview tab content ── */

function OverviewContent({
  project,
  projectId,
  companyId,
  onUpdate,
  imageUploadHandler,
  onNavigateToFiles,
}: {
  project: { description: string | null; status: string; targetDate: string | null };
  projectId: string;
  companyId: string;
  onUpdate: (data: Record<string, unknown>) => void;
  imageUploadHandler?: (file: File) => Promise<string>;
  onNavigateToFiles: (filePath?: string) => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pushToast } = useToast();

  const { data: taskList } = useQuery({
    queryKey: queryKeys.tasks.listByProject(companyId, projectId),
    queryFn: () => tasksApi.list(companyId, { projectId }),
    enabled: !!companyId,
  });

  const { data: agentList } = useQuery({
    queryKey: queryKeys.agents.list(companyId),
    queryFn: () => agentsApi.list(companyId),
    enabled: !!companyId,
  });

  const { data: liveRuns } = useQuery({
    queryKey: queryKeys.liveRuns(companyId),
    queryFn: () => heartbeatsApi.liveRunsForCompany(companyId),
    enabled: !!companyId,
    refetchInterval: 5000,
  });

  const { data: filesData } = useQuery({
    queryKey: queryKeys.projects.files(projectId, 2),
    queryFn: () => projectsApi.listFiles(projectId, companyId, 2),
    enabled: !!companyId,
  });

  const mtdFrom = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  }, []);

  const { data: costSummary } = useQuery({
    queryKey: queryKeys.costs.summary(companyId, mtdFrom),
    queryFn: () => costsApi.summary(companyId, mtdFrom),
    enabled: !!companyId,
  });

  const { data: costByProject } = useQuery({
    queryKey: queryKeys.costs.byProject(companyId, mtdFrom),
    queryFn: () => costsApi.byProject(companyId, mtdFrom),
    enabled: !!companyId,
  });

  const queryClient = useQueryClient();

  const pauseAllAgents = useMutation({
    mutationFn: async () => {
      const activeAgents = (agentList ?? []).filter(
        (a) => a.status !== "paused" && a.status !== "terminated" && a.status !== "pending_approval",
      );
      await Promise.all(activeAgents.map((a) => agentsApi.pause(a.id, companyId)));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.agents.list(companyId) });
      pushToast({ title: t("projects.allAgentsPaused"), tone: "success" });
    },
  });

  const tasks = taskList ?? [];
  const agents = agentList ?? [];
  const agentMap = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  // Project cost (from by-project data, filtered for this project)
  const projectCost = useMemo(() => {
    if (!costByProject) return null;
    return costByProject.find((c) => c.projectId === projectId) ?? null;
  }, [costByProject, projectId]);

  // Task summary stats
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const task of tasks) {
      counts[task.status] = (counts[task.status] ?? 0) + 1;
    }
    return counts;
  }, [tasks]);

  const totalTasks = tasks.length;

  // Attention items
  const attentionItems = useMemo(() => {
    const items: Array<{
      type: "blocked" | "in_review" | "running";
      task: Task;
      agentName?: string;
    }> = [];

    const liveTaskIds = new Set((liveRuns ?? []).filter((r) => r.taskId).map((r) => r.taskId!));

    for (const task of tasks) {
      if (task.status === "blocked") {
        const agent = task.assigneeAgentId ? agentMap.get(task.assigneeAgentId) : null;
        items.push({ type: "blocked", task, agentName: agent?.name });
      } else if (task.status === "in_review") {
        const agent = task.assigneeAgentId ? agentMap.get(task.assigneeAgentId) : null;
        items.push({ type: "in_review", task, agentName: agent?.name });
      } else if (liveTaskIds.has(task.id)) {
        const agent = task.assigneeAgentId ? agentMap.get(task.assigneeAgentId) : null;
        items.push({ type: "running", task, agentName: agent?.name });
      }
    }
    return items;
  }, [tasks, liveRuns, agentMap]);

  // Recent deliverables (completed tasks, sorted by completedAt)
  const recentDeliverables = useMemo(() => {
    return tasks
      .filter((t) => t.status === "done")
      .sort((a, b) => {
        const aDate = a.completedAt ? new Date(a.completedAt).getTime() : 0;
        const bDate = b.completedAt ? new Date(b.completedAt).getTime() : 0;
        return bDate - aDate;
      })
      .slice(0, 6);
  }, [tasks]);

  // Recent files (from workspace, sorted by modification time)
  const recentFiles = useMemo(() => {
    if (!filesData?.files) return [];
    const flat: Array<{ name: string; path: string; modifiedAt?: string; size?: number }> = [];
    function walk(entries: FileEntry[]) {
      for (const e of entries) {
        if (e.type === "file") flat.push(e);
        if (e.children) walk(e.children);
      }
    }
    walk(filesData.files);
    flat.sort((a, b) => (b.modifiedAt ?? "").localeCompare(a.modifiedAt ?? ""));
    return flat.slice(0, 8);
  }, [filesData]);

  const doneCount = statusCounts["done"] ?? 0;
  const blockedCount = statusCounts["blocked"] ?? 0;
  const progressPct = totalTasks > 0 ? Math.round((doneCount / totalTasks) * 100) : 0;
  const budgetPct = costSummary && costSummary.budgetCents > 0 ? costSummary.utilizationPercent : 0;

  return (
    <div className="space-y-8">
      {/* Description */}
      <InlineEditor
        value={project.description ?? ""}
        onSave={(description) => onUpdate({ description })}
        as="p"
        className="text-sm text-muted-foreground"
        placeholder={t("projects.addDescription")}
        multiline
        imageUploadHandler={imageUploadHandler}
      />

      {/* Needs Attention — always first (action items) */}
      {attentionItems.length > 0 && (
        <div>
          <h3 className="text-base font-semibold mb-4">{t("projects.projectAttention", { defaultValue: "Project status alerts" })}</h3>
          <div className="space-y-2">
            {attentionItems.map((item) => (
              <button
                type="button"
                key={item.task.id}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg border border-border text-sm text-left hover:bg-accent/30 transition-colors"
                onClick={() => navigate(`/tasks/${item.task.identifier ?? item.task.id}`)}
              >
                {item.type === "blocked" && <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />}
                {item.type === "in_review" && <Clock className="h-4 w-4 text-purple-500 shrink-0" />}
                {item.type === "running" && <Loader2 className="h-4 w-4 text-amber-500 animate-spin shrink-0" />}
                <span className="truncate flex-1">{item.task.title}</span>
                {item.agentName && (
                  <span className="text-sm text-muted-foreground shrink-0">{item.agentName}</span>
                )}
                <StatusBadge
                  status={
                    item.type === "running" ? "in_progress" : item.task.status
                  }
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {attentionItems.length === 0 && totalTasks > 0 && (
        <div className="rounded-lg bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
          {t("projects.noAttentionItems", { defaultValue: "All clear — nothing needs attention." })}
        </div>
      )}

      {/* Task Summary — progress overview */}
      {totalTasks > 0 && (
        <div>
          <h3 className="text-base font-semibold mb-4">{t("projects.taskSummary")}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(Object.entries(STATUS_CONFIG) as [StatusKey, typeof STATUS_CONFIG[StatusKey]][]).map(
              ([status, config]) => {
                const count = statusCounts[status] ?? 0;
                if (count === 0 && (status === "cancelled" || status === "backlog")) return null;
                return (
                  <div
                    key={status}
                    className={cn("rounded-lg px-4 py-3", config.color)}
                  >
                    <div className="text-2xl font-bold">{count}</div>
                    <div className="text-sm text-muted-foreground">{t(config.i18nKey)}</div>
                  </div>
                );
              },
            )}
          </div>
          {/* Progress bar */}
          <div className="mt-4">
            <div className="flex h-2.5 rounded-full overflow-hidden bg-muted">
              {doneCount > 0 && (
                <div
                  className="bg-emerald-500 transition-all"
                  style={{ width: `${(doneCount / totalTasks) * 100}%` }}
                />
              )}
              {(statusCounts["in_progress"] ?? 0) > 0 && (
                <div
                  className="bg-amber-500 transition-all"
                  style={{ width: `${((statusCounts["in_progress"] ?? 0) / totalTasks) * 100}%` }}
                />
              )}
              {(statusCounts["in_review"] ?? 0) > 0 && (
                <div
                  className="bg-purple-500 transition-all"
                  style={{ width: `${((statusCounts["in_review"] ?? 0) / totalTasks) * 100}%` }}
                />
              )}
              {blockedCount > 0 && (
                <div
                  className="bg-red-500 transition-all"
                  style={{ width: `${(blockedCount / totalTasks) * 100}%` }}
                />
              )}
            </div>
            <p className="text-sm text-muted-foreground mt-1.5">
              {progressPct}% {t("projects.completed", { defaultValue: "completed" })} — {doneCount}/{totalTasks}
            </p>
          </div>
        </div>
      )}

      {totalTasks === 0 && (
        <p className="text-sm text-muted-foreground">{t("projects.noTasks")}</p>
      )}

      {/* Recent Deliverables */}
      {recentDeliverables.length > 0 && (
        <div>
          <h3 className="text-base font-semibold mb-4">{t("projects.recentDeliverables")}</h3>
          <div className="space-y-1">
            {recentDeliverables.map((task) => {
              const agent = task.assigneeAgentId ? agentMap.get(task.assigneeAgentId) : null;
              return (
                <button
                  type="button"
                  key={task.id}
                  className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm text-left hover:bg-accent/50 transition-colors"
                  onClick={() => navigate(`/tasks/${task.identifier ?? task.id}`)}
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span className="truncate flex-1">{task.title}</span>
                  {agent && (
                    <span className="text-sm text-muted-foreground shrink-0">{agent.name}</span>
                  )}
                  {task.completedAt && (
                    <span className="text-sm text-muted-foreground shrink-0">
                      {new Date(task.completedAt).toLocaleDateString()}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Cost & Budget */}
      {(projectCost || costSummary) && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold">{t("projects.costBudget")}</h3>
            <span className="text-sm text-muted-foreground">{t("projects.monthToDate")}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {/* Project spend */}
            <div className="rounded-lg px-4 py-3 bg-muted/50 border border-border">
              <div className="flex items-center gap-1.5 mb-1.5">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">{t("projects.projectSpend")}</span>
              </div>
              <div className="text-2xl font-bold">
                ${((projectCost?.costCents ?? 0) / 100).toFixed(2)}
              </div>
              {projectCost && (projectCost.inputTokens > 0 || projectCost.outputTokens > 0) && (
                <div className="text-sm text-muted-foreground mt-1">
                  {t("projects.inputTokens")} {(projectCost.inputTokens / 1000).toFixed(0)}k
                  {" / "}
                  {t("projects.outputTokens")} {(projectCost.outputTokens / 1000).toFixed(0)}k
                </div>
              )}
            </div>
            {/* Company budget */}
            <div className="rounded-lg px-4 py-3 bg-muted/50 border border-border">
              <div className="flex items-center gap-1.5 mb-1.5">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">{t("projects.companyBudget")}</span>
              </div>
              {costSummary && costSummary.budgetCents > 0 ? (
                <>
                  <div className="text-2xl font-bold">
                    ${(costSummary.spendCents / 100).toFixed(2)}
                    <span className="text-base font-normal text-muted-foreground">
                      {" / "}${(costSummary.budgetCents / 100).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className={cn(
                          "h-full rounded-full transition-all",
                          budgetPct >= 90 ? "bg-red-500" : budgetPct >= 70 ? "bg-yellow-500" : "bg-emerald-500",
                        )}
                        style={{ width: `${Math.min(budgetPct, 100)}%` }}
                      />
                    </div>
                    <span className={cn(
                      "text-xs font-medium rounded-full px-2 py-0.5",
                      budgetPct >= 90
                        ? "bg-red-500/15 text-red-700 dark:text-red-400"
                        : budgetPct >= 70
                          ? "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
                    )}>
                      {budgetPct >= 90
                        ? t("dashboard.risk.over")
                        : budgetPct >= 70
                          ? t("dashboard.risk.watch")
                          : t("dashboard.risk.healthy")}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {t("projects.utilization", { percent: budgetPct })}
                    </span>
                  </div>
                </>
              ) : (
                <div className="text-sm text-muted-foreground">{t("projects.noBudgetSet")}</div>
              )}
            </div>
            {/* Pause all agents */}
            <div className="rounded-lg px-4 py-3 bg-muted/50 border border-border flex flex-col justify-center">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  if (window.confirm(t("projects.pauseAllConfirm"))) {
                    pauseAllAgents.mutate();
                  }
                }}
                disabled={pauseAllAgents.isPending || agents.every((a) => a.status === "paused" || a.status === "terminated")}
              >
                <PauseCircle className="h-4 w-4 mr-1.5" />
                {t("projects.pauseAllAgents")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Recent Files */}
      {recentFiles.length > 0 && (
        <div>
          <h3 className="text-base font-semibold mb-4">{t("projects.recentFiles")}</h3>
          <div className="space-y-1">
            {recentFiles.map((file) => (
              <button
                key={file.path}
                type="button"
                className="w-full flex items-center gap-3 px-4 py-2 rounded-lg text-sm text-left hover:bg-accent/50 transition-colors"
                onClick={() => onNavigateToFiles(file.path)}
              >
                <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                <span className="truncate flex-1">{file.path}</span>
                {file.modifiedAt && (
                  <span className="text-sm text-muted-foreground shrink-0">
                    {new Date(file.modifiedAt).toLocaleDateString()}
                  </span>
                )}
              </button>
            ))}
            <button
              type="button"
              className="text-sm text-muted-foreground hover:text-foreground mt-1 px-4"
              onClick={() => onNavigateToFiles()}
            >
              {t("projects.viewFile")} &rarr;
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Color picker popover ── */

function ColorPicker({
  currentColor,
  onSelect,
}: {
  currentColor: string;
  onSelect: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="shrink-0 h-5 w-5 rounded-md cursor-pointer hover:ring-2 hover:ring-foreground/20 transition-[box-shadow]"
        style={{ backgroundColor: currentColor }}
        aria-label="Change project color"
      />
      {open && (
        <div className="absolute top-full left-0 mt-2 p-2 bg-popover border border-border rounded-lg shadow-lg z-50 w-max">
          <div className="grid grid-cols-5 gap-1.5">
            {PROJECT_COLORS.map((color) => (
              <button
                key={color}
                onClick={() => {
                  onSelect(color);
                  setOpen(false);
                }}
                className={`h-6 w-6 rounded-md cursor-pointer transition-[transform,box-shadow] duration-150 hover:scale-110 ${
                  color === currentColor
                    ? "ring-2 ring-foreground ring-offset-1 ring-offset-background"
                    : "hover:ring-2 hover:ring-foreground/30"
                }`}
                style={{ backgroundColor: color }}
                aria-label={`Select color ${color}`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ── File tree node ── */

function FileTreeNode({
  entry,
  depth,
  selectedPath,
  onSelect,
}: {
  entry: FileEntry;
  depth: number;
  selectedPath: string | null;
  onSelect: (path: string) => void;
}) {
  const [expanded, setExpanded] = useState(depth < 2);
  const isDir = entry.type === "directory";
  const isSelected = entry.path === selectedPath;

  return (
    <div>
      <button
        className={cn(
          "w-full flex items-center gap-1.5 px-2 py-1 text-sm rounded text-left hover:bg-accent/50 transition-colors",
          isSelected && "bg-accent",
        )}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => {
          if (isDir) setExpanded(!expanded);
          else onSelect(entry.path);
        }}
      >
        {isDir ? (
          <>
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            )}
            {expanded ? (
              <FolderOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            ) : (
              <Folder className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            )}
          </>
        ) : (
          <>
            <span className="w-3.5 shrink-0" />
            <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          </>
        )}
        <span className="truncate">{entry.name}</span>
      </button>
      {isDir && expanded && entry.children && (
        <div>
          {entry.children.map((child) => (
            <FileTreeNode
              key={child.path}
              entry={child}
              depth={depth + 1}
              selectedPath={selectedPath}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ── File content viewer ── */

function FileViewer({
  projectId,
  companyId,
  filePath,
  onClose,
}: {
  projectId: string;
  companyId: string;
  filePath: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.projects.fileContent(projectId, filePath),
    queryFn: () => projectsApi.readFile(projectId, filePath, companyId),
    enabled: !!filePath,
  });

  const isMd = data?.ext === ".md";

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center gap-2 px-4 py-2 border-b border-border shrink-0">
        <button type="button" title="Close" onClick={onClose} className="p-1 rounded hover:bg-accent/50">
          <X className="h-4 w-4" />
        </button>
        <FileText className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium truncate">{filePath}</span>
        {data && (
          <span className="text-xs text-muted-foreground ml-auto">
            {(data.size / 1024).toFixed(1)} KB
          </span>
        )}
      </div>
      <div className="flex-1 overflow-auto p-4">
        {isLoading && <Loader2 className="h-5 w-5 animate-spin text-muted-foreground mx-auto mt-8" />}
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
        {data && isMd && (
          <MarkdownBody className="prose prose-sm dark:prose-invert max-w-none text-sm leading-relaxed">
            {data.content}
          </MarkdownBody>
        )}
        {data && !isMd && (
          <pre className="text-xs font-mono whitespace-pre-wrap break-words">{data.content}</pre>
        )}
      </div>
    </div>
  );
}

/* ── Files tab ── */

function FilesContent({
  projectId,
  companyId,
  initialFilePath,
}: {
  projectId: string;
  companyId: string;
  initialFilePath?: string;
}) {
  const { t } = useTranslation();
  const [selectedFile, setSelectedFile] = useState<string | null>(initialFilePath ?? null);

  const { data: filesData, isLoading } = useQuery({
    queryKey: queryKeys.projects.files(projectId),
    queryFn: () => projectsApi.listFiles(projectId, companyId),
    enabled: !!companyId,
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
        <Loader2 className="h-4 w-4 animate-spin" />
        {t("projects.loadingFiles")}
      </div>
    );
  }

  if (!filesData?.root) {
    return <p className="text-sm text-muted-foreground">{t("projects.noWorkspaceFiles")}</p>;
  }

  const files = filesData.files ?? [];
  if (files.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("projects.noRecentFiles")}</p>;
  }

  return (
    <div className="flex gap-0 border border-border rounded-lg overflow-hidden" style={{ minHeight: "400px" }}>
      {/* File tree */}
      <div className="w-64 shrink-0 border-r border-border overflow-auto bg-muted/30">
        <div className="px-3 py-2 text-xs text-muted-foreground border-b border-border truncate" title={filesData.root}>
          {filesData.root}
        </div>
        <div className="py-1">
          {files.map((entry) => (
            <FileTreeNode
              key={entry.path}
              entry={entry}
              depth={0}
              selectedPath={selectedFile}
              onSelect={setSelectedFile}
            />
          ))}
        </div>
      </div>

      {/* File content */}
      <div className="flex-1 min-w-0">
        {selectedFile ? (
          <FileViewer
            projectId={projectId}
            companyId={companyId}
            filePath={selectedFile}
            onClose={() => setSelectedFile(null)}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
            {t("projects.viewFile")}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── List (tasks) tab content ── */

function ProjectTasksList({ projectId, companyId }: { projectId: string; companyId: string }) {
  const queryClient = useQueryClient();

  const { data: agents } = useQuery({
    queryKey: queryKeys.agents.list(companyId),
    queryFn: () => agentsApi.list(companyId),
    enabled: !!companyId,
  });

  const { data: liveRuns } = useQuery({
    queryKey: queryKeys.liveRuns(companyId),
    queryFn: () => heartbeatsApi.liveRunsForCompany(companyId),
    enabled: !!companyId,
    refetchInterval: 5000,
  });

  const liveTaskIds = useMemo(() => {
    const ids = new Set<string>();
    for (const run of liveRuns ?? []) {
      if (run.taskId) ids.add(run.taskId);
    }
    return ids;
  }, [liveRuns]);

  const { data: tasks, isLoading, error } = useQuery({
    queryKey: queryKeys.tasks.listByProject(companyId, projectId),
    queryFn: () => tasksApi.list(companyId, { projectId }),
    enabled: !!companyId,
  });

  const updateTask = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) =>
      tasksApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.listByProject(companyId, projectId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.list(companyId) });
    },
  });

  return (
    <TasksList
      tasks={tasks ?? []}
      isLoading={isLoading}
      error={error as Error | null}
      agents={agents}
      liveTaskIds={liveTaskIds}
      projectId={projectId}
      viewStateKey={`arkvo:project-view:${projectId}`}
      onUpdateTask={(id, data) => updateTask.mutate({ id, data })}
    />
  );
}

/* ── Main project page ── */

export function ProjectDetail() {
  const { t } = useTranslation();
  const { companyPrefix, projectId, filter } = useParams<{
    companyPrefix?: string;
    projectId: string;
    filter?: string;
  }>();
  const { companies, selectedCompanyId, setSelectedCompanyId } = useCompany();
  const { openPanel, closePanel, panelVisible, setPanelVisible } = usePanel();
  const { setBreadcrumbs } = useBreadcrumbs();
  const [mobilePropsOpen, setMobilePropsOpen] = useState(false);
  const [filePreviewPath, setFilePreviewPath] = useState<string | undefined>();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const routeProjectRef = projectId ?? "";
  const routeCompanyId = useMemo(() => {
    if (!companyPrefix) return null;
    const requestedPrefix = companyPrefix.toUpperCase();
    return companies.find((company) => company.taskPrefix.toUpperCase() === requestedPrefix)?.id ?? null;
  }, [companies, companyPrefix]);
  const lookupCompanyId = routeCompanyId ?? selectedCompanyId ?? undefined;
  const canFetchProject = routeProjectRef.length > 0 && (isUuidLike(routeProjectRef) || Boolean(lookupCompanyId));

  const activeTab = routeProjectRef ? resolveProjectTab(location.pathname, routeProjectRef) : null;

  const { data: project, isLoading, error } = useQuery({
    queryKey: [...queryKeys.projects.detail(routeProjectRef), lookupCompanyId ?? null],
    queryFn: () => projectsApi.get(routeProjectRef, lookupCompanyId),
    enabled: canFetchProject,
  });
  const canonicalProjectRef = project ? projectRouteRef(project) : routeProjectRef;
  const projectLookupRef = project?.id ?? routeProjectRef;
  const resolvedCompanyId = project?.companyId ?? selectedCompanyId;

  const { data: tabFilesData } = useQuery({
    queryKey: queryKeys.projects.files(project?.id ?? ""),
    queryFn: () => projectsApi.listFiles(project!.id, resolvedCompanyId!),
    enabled: !!project?.id && !!resolvedCompanyId,
  });
  const filesCount = useMemo(() => {
    function countFiles(entries: FileEntry[]): number {
      let n = 0;
      for (const e of entries) {
        if (e.type === "file") n++;
        if (e.children) n += countFiles(e.children);
      }
      return n;
    }
    return tabFilesData?.files ? countFiles(tabFilesData.files) : 0;
  }, [tabFilesData]);

  useEffect(() => {
    if (!project?.companyId || project.companyId === selectedCompanyId) return;
    setSelectedCompanyId(project.companyId, { source: "route_sync" });
  }, [project?.companyId, selectedCompanyId, setSelectedCompanyId]);

  const invalidateProject = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(routeProjectRef) });
    queryClient.invalidateQueries({ queryKey: queryKeys.projects.detail(projectLookupRef) });
    if (resolvedCompanyId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.list(resolvedCompanyId) });
    }
  };

  const updateProject = useMutation({
    mutationFn: (data: Record<string, unknown>) =>
      projectsApi.update(projectLookupRef, data, resolvedCompanyId ?? lookupCompanyId),
    onSuccess: invalidateProject,
  });

  const deleteProject = useMutation({
    mutationFn: () => projectsApi.remove(projectLookupRef, resolvedCompanyId ?? lookupCompanyId),
    onSuccess: () => {
      if (resolvedCompanyId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.projects.list(resolvedCompanyId) });
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(resolvedCompanyId) });
      }
      navigate("/projects");
    },
  });

  const uploadImage = useMutation({
    mutationFn: async (file: File) => {
      if (!resolvedCompanyId) throw new Error("No company selected");
      return assetsApi.uploadImage(resolvedCompanyId, file, `projects/${projectLookupRef || "draft"}`);
    },
  });

  useEffect(() => {
    setBreadcrumbs([
      { label: t("nav.projects"), href: "/projects" },
      { label: project?.name ?? routeProjectRef ?? t("common.company") },
    ]);
  }, [setBreadcrumbs, project, routeProjectRef]);

  useEffect(() => {
    if (!project) return;
    if (routeProjectRef === canonicalProjectRef) return;
    if (activeTab === "overview") {
      navigate(`/projects/${canonicalProjectRef}/overview`, { replace: true });
      return;
    }
    if (activeTab === "list") {
      if (filter) {
        navigate(`/projects/${canonicalProjectRef}/tasks/${filter}`, { replace: true });
        return;
      }
      navigate(`/projects/${canonicalProjectRef}/tasks`, { replace: true });
      return;
    }
    if (activeTab === "files") {
      navigate(`/projects/${canonicalProjectRef}/files`, { replace: true });
      return;
    }
    navigate(`/projects/${canonicalProjectRef}`, { replace: true });
  }, [project, routeProjectRef, canonicalProjectRef, activeTab, filter, navigate]);

  useEffect(() => {
    if (project) {
      openPanel(<ProjectProperties project={project} onUpdate={(data) => updateProject.mutate(data)} onDelete={() => deleteProject.mutate()} />);
    }
    return () => closePanel();
  }, [project]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleNavigateToFiles = useCallback(
    (filePath?: string) => {
      setFilePreviewPath(filePath);
      navigate(`/projects/${canonicalProjectRef}/files`);
    },
    [canonicalProjectRef, navigate],
  );

  // Redirect bare /projects/:id to /projects/:id/overview
  if (routeProjectRef && activeTab === null) {
    return <Navigate to={`/projects/${canonicalProjectRef}/overview`} replace />;
  }

  if (isLoading) return <PageSkeleton variant="detail" />;
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  if (!project) return null;

  const handleTabChange = (tab: ProjectTab) => {
    if (tab === "overview") {
      navigate(`/projects/${canonicalProjectRef}/overview`);
    } else if (tab === "files") {
      navigate(`/projects/${canonicalProjectRef}/files`);
    } else {
      navigate(`/projects/${canonicalProjectRef}/tasks`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3">
        <div className="h-7 flex items-center">
          <ColorPicker
            currentColor={project.color ?? "#6366f1"}
            onSelect={(color) => updateProject.mutate({ color })}
          />
        </div>
        <InlineEditor
          value={project.name}
          onSave={(name) => updateProject.mutate({ name })}
          as="h2"
          className="text-xl font-bold"
        />
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto md:hidden shrink-0"
          onClick={() => setMobilePropsOpen(true)}
          title={t("projects.properties")}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          className={cn(
            "shrink-0 ml-auto transition-opacity duration-200 hidden md:flex",
            panelVisible ? "opacity-0 pointer-events-none w-0 overflow-hidden" : "opacity-100",
          )}
          onClick={() => setPanelVisible(true)}
          title={t("projects.showProperties")}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </Button>
      </div>

      {/* Top-level project tabs */}
      <div className="flex items-center gap-1 border-b border-border">
        {(["overview", "list", "files"] as ProjectTab[]).map((tab) => (
          <button
            key={tab}
            className={`px-3 py-2 text-sm font-medium transition-colors border-b-2 ${
              activeTab === tab
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => handleTabChange(tab)}
          >
            {tab === "overview"
              ? t("projects.overview")
              : tab === "list"
                ? t("projects.list")
                : (<>{t("projects.files")}{filesCount > 0 && <span className="ml-1.5 text-xs text-muted-foreground">{filesCount}</span>}</>)}
          </button>
        ))}
      </div>

      {/* Tab content */}
      {activeTab === "overview" && resolvedCompanyId && (
        <OverviewContent
          project={project}
          projectId={project.id}
          companyId={resolvedCompanyId}
          onUpdate={(data) => updateProject.mutate(data)}
          imageUploadHandler={async (file) => {
            const asset = await uploadImage.mutateAsync(file);
            return asset.contentPath;
          }}
          onNavigateToFiles={handleNavigateToFiles}
        />
      )}

      {activeTab === "list" && project?.id && resolvedCompanyId && (
        <ProjectTasksList projectId={project.id} companyId={resolvedCompanyId} />
      )}

      {activeTab === "files" && project?.id && resolvedCompanyId && (
        <FilesContent
          projectId={project.id}
          companyId={resolvedCompanyId}
          initialFilePath={filePreviewPath}
        />
      )}

      {/* Mobile properties drawer */}
      <Sheet open={mobilePropsOpen} onOpenChange={setMobilePropsOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] pb-[env(safe-area-inset-bottom)]">
          <SheetHeader>
            <SheetTitle className="text-sm">{t("projects.properties")}</SheetTitle>
          </SheetHeader>
          <ScrollArea className="flex-1 overflow-y-auto">
            <div className="px-4 pb-4">
              <ProjectProperties project={project} onUpdate={(data) => updateProject.mutate(data)} onDelete={() => deleteProject.mutate()} />
            </div>
          </ScrollArea>
        </SheetContent>
      </Sheet>
    </div>
  );
}

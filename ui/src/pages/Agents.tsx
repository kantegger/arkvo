import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useLocation } from "@/lib/router";
import { useQuery } from "@tanstack/react-query";
import { agentsApi, type OrgNode } from "../api/agents";
import { heartbeatsApi } from "../api/heartbeats";
import { tasksApi } from "../api/tasks";
import { useCompany } from "../context/CompanyContext";
import { useDialog } from "../context/DialogContext";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { useSidebar } from "../context/SidebarContext";
import { queryKeys } from "../lib/queryKeys";
import { StatusBadge } from "../components/StatusBadge";
import { agentStatusDot, agentStatusDotDefault } from "../lib/status-colors";
import { VirtualList } from "../components/VirtualList";
import { EmptyState } from "../components/EmptyState";
import { PageSkeleton } from "../components/PageSkeleton";
import { relativeTime, cn, agentRouteRef, agentUrl } from "../lib/utils";
import { PageTabBar } from "../components/PageTabBar";
import { Tabs } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Bot, Plus, List, GitBranch, SlidersHorizontal } from "lucide-react";
import { AGENT_ROLE_LABELS, type Agent, type Task } from "@arkvo/shared";

const adapterLabels: Record<string, string> = {
  claude_local: "Claude",
  codex_local: "Codex",
  opencode_local: "OpenCode",
  cursor: "Cursor",
  openclaw_gateway: "OpenClaw Gateway",
  process: "Process",
  http: "HTTP",
};

const roleLabels = AGENT_ROLE_LABELS as Record<string, string>;

function isHeartbeatEnabled(agent: Agent): boolean {
  const hb = (agent.runtimeConfig as Record<string, unknown>)?.heartbeat;
  return typeof hb === "object" && hb !== null && (hb as Record<string, unknown>).enabled === true;
}

type FilterTab = "all" | "active" | "paused" | "error";

function matchesFilter(status: string, tab: FilterTab, showTerminated: boolean): boolean {
  if (status === "terminated") return showTerminated;
  if (tab === "all") return true;
  if (tab === "active") return status === "active" || status === "running" || status === "idle";
  if (tab === "paused") return status === "paused";
  if (tab === "error") return status === "error";
  return true;
}

function filterAgents(agents: Agent[], tab: FilterTab, showTerminated: boolean): Agent[] {
  return agents.filter((a) => matchesFilter(a.status, tab, showTerminated));
}

function filterOrgTree(nodes: OrgNode[], tab: FilterTab, showTerminated: boolean): OrgNode[] {
  return nodes.reduce<OrgNode[]>((acc, node) => {
    const filteredReports = filterOrgTree(node.reports, tab, showTerminated);
    if (matchesFilter(node.status, tab, showTerminated) || filteredReports.length > 0) {
      acc.push({ ...node, reports: filteredReports });
    }
    return acc;
  }, []);
}

export function Agents() {
  const { t } = useTranslation();
  const { selectedCompanyId } = useCompany();
  const { openNewAgent } = useDialog();
  const { setBreadcrumbs } = useBreadcrumbs();
  const navigate = useNavigate();
  const location = useLocation();
  const { isMobile } = useSidebar();
  const pathSegment = location.pathname.split("/").pop() ?? "all";
  const tab: FilterTab = (pathSegment === "all" || pathSegment === "active" || pathSegment === "paused" || pathSegment === "error") ? pathSegment : "all";
  const [view, setView] = useState<"list" | "org">("org");
  const forceListView = isMobile;
  const effectiveView: "list" | "org" = forceListView ? "list" : view;
  const [showTerminated, setShowTerminated] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const { data: agents, isLoading, error } = useQuery({
    queryKey: queryKeys.agents.list(selectedCompanyId!),
    queryFn: () => agentsApi.list(selectedCompanyId!),
    enabled: !!selectedCompanyId,
  });

  const { data: orgTree } = useQuery({
    queryKey: queryKeys.org(selectedCompanyId!),
    queryFn: () => agentsApi.org(selectedCompanyId!),
    enabled: !!selectedCompanyId && effectiveView === "org",
  });

  const { data: runs } = useQuery({
    queryKey: queryKeys.heartbeats(selectedCompanyId!),
    queryFn: () => heartbeatsApi.list(selectedCompanyId!),
    enabled: !!selectedCompanyId,
    refetchInterval: 15_000,
  });

  const { data: tasks } = useQuery({
    queryKey: queryKeys.tasks.listByStatus(selectedCompanyId!, "in_progress"),
    queryFn: () => tasksApi.list(selectedCompanyId!, { status: "in_progress" }),
    enabled: !!selectedCompanyId,
  });

  // Map agentId -> first live run + live run count
  const liveRunByAgent = useMemo(() => {
    const map = new Map<string, { runId: string; liveCount: number; taskId?: string }>();
    for (const r of runs ?? []) {
      if (r.status !== "running" && r.status !== "queued") continue;
      const existing = map.get(r.agentId);
      if (existing) {
        existing.liveCount += 1;
        continue;
      }
      const ctx = r.contextSnapshot as Record<string, unknown> | null;
      const taskId = ctx && typeof ctx.issueId === "string" ? ctx.issueId : typeof ctx?.taskId === "string" ? ctx.taskId : undefined;
      map.set(r.agentId, { runId: r.id, liveCount: 1, taskId });
    }
    return map;
  }, [runs]);

  // Map agentId -> latest failed run error message
  const lastFailedByAgent = useMemo(() => {
    const map = new Map<string, string>();
    if (!runs) return map;
    const sorted = [...runs].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    for (const r of sorted) {
      if (map.has(r.agentId)) continue;
      if (r.status === "failed" || r.status === "timed_out") {
        const msg = r.error?.split("\n").find((l: string) => l.trim()) ?? r.status;
        map.set(r.agentId, msg.length > 80 ? msg.slice(0, 80) + "…" : msg);
      }
    }
    return map;
  }, [runs]);

  // Map taskId -> task for displaying current task title
  const taskById = useMemo(() => {
    const map = new Map<string, Task>();
    for (const task of tasks ?? []) map.set(task.id, task);
    return map;
  }, [tasks]);

  // Map agentId -> currently assigned task (most recently updated in_progress)
  const currentTaskByAgent = useMemo(() => {
    const map = new Map<string, Task>();
    for (const task of tasks ?? []) {
      if (task.status !== "in_progress" || !task.assigneeAgentId) continue;
      const existing = map.get(task.assigneeAgentId);
      if (!existing || new Date(task.updatedAt).getTime() > new Date(existing.updatedAt).getTime()) {
        map.set(task.assigneeAgentId, task);
      }
    }
    return map;
  }, [tasks]);

  const agentMap = useMemo(() => {
    const map = new Map<string, Agent>();
    for (const a of agents ?? []) map.set(a.id, a);
    return map;
  }, [agents]);

  useEffect(() => {
    setBreadcrumbs([{ label: t("nav.agents") }]);
  }, [setBreadcrumbs]);

  if (!selectedCompanyId) {
    return <EmptyState icon={Bot} message={t("agents.selectCompany")} />;
  }

  if (isLoading) {
    return <PageSkeleton variant="list" />;
  }

  const filtered = filterAgents(agents ?? [], tab, showTerminated);
  const filteredOrg = filterOrgTree(orgTree ?? [], tab, showTerminated);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={tab} onValueChange={(v) => navigate(`/agents/${v}`)}>
          <PageTabBar
            items={[
              { value: "all", label: t("agents.all") },
              { value: "active", label: t("agents.active") },
              { value: "paused", label: t("agents.paused") },
              { value: "error", label: t("agents.error") },
            ]}
            value={tab}
            onValueChange={(v) => navigate(`/agents/${v}`)}
          />
        </Tabs>
        <div className="flex items-center gap-2">
          {/* Filters */}
          <div className="relative">
            <button
              type="button"
              className={cn(
                "flex items-center gap-1.5 px-2 py-1.5 text-xs transition-colors border border-border",
                filtersOpen || showTerminated ? "text-foreground bg-accent" : "text-muted-foreground hover:bg-accent/50"
              )}
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <SlidersHorizontal className="h-3 w-3" />
              {t("agents.filters")}
              {showTerminated && <span className="ml-0.5 px-1 bg-foreground/10 rounded text-[10px]">1</span>}
            </button>
            {filtersOpen && (
              <div className="absolute right-0 top-full mt-1 z-50 w-48 border border-border bg-popover shadow-md p-1">
                <button
                  type="button"
                  className="flex items-center gap-2 w-full px-2 py-1.5 text-xs text-left hover:bg-accent/50 transition-colors"
                  onClick={() => setShowTerminated(!showTerminated)}
                >
                  <span className={cn(
                    "flex items-center justify-center h-3.5 w-3.5 border border-border rounded-sm",
                    showTerminated && "bg-foreground"
                  )}>
                    {showTerminated && <span className="text-background text-[10px] leading-none">&#10003;</span>}
                  </span>
                  {t("agents.showTerminated")}
                </button>
              </div>
            )}
          </div>
          {/* View toggle */}
          {!forceListView && (
            <div className="flex items-center border border-border">
              <button
                type="button"
                aria-label={t("tasks.listView")}
                className={cn(
                  "p-1.5 transition-colors",
                  effectiveView === "list" ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/50"
                )}
                onClick={() => setView("list")}
              >
                <List className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={t("nav.orgChart")}
                className={cn(
                  "p-1.5 transition-colors",
                  effectiveView === "org" ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/50"
                )}
                onClick={() => setView("org")}
              >
                <GitBranch className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <Button size="sm" variant="outline" onClick={openNewAgent}>
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            {t("agents.newAgent")}
          </Button>
        </div>
      </div>

      {filtered.length > 0 && (
        <p className="text-sm text-muted-foreground">{t("agents.agentCount", { count: filtered.length })}</p>
      )}

      {error && <p className="text-sm text-destructive">{error.message}</p>}

      {agents && agents.length === 0 && (
        <EmptyState
          icon={Bot}
          message={t("agents.createFirst")}
          action={t("agents.newAgent")}
          onAction={openNewAgent}
        />
      )}

      {/* List view */}
      {effectiveView === "list" && filtered.length > 0 && (
        <div className="border border-border rounded-lg">
          <VirtualList
            items={filtered}
            itemHeight={64}
            keyExtractor={(agent) => agent.id}
            renderItem={(agent) => (
              <AgentRow
                agent={agent}
                liveRun={liveRunByAgent.get(agent.id)}
                lastError={lastFailedByAgent.get(agent.id)}
                currentTask={currentTaskByAgent.get(agent.id)}
                taskById={taskById}
              />
            )}
          />
        </div>
      )}

      {effectiveView === "list" && agents && agents.length > 0 && filtered.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-8">
          {t("agents.noMatchFilter")}
        </p>
      )}

      {/* Org chart view */}
      {effectiveView === "org" && filteredOrg.length > 0 && (
        <div className="border border-border rounded-lg py-1">
          {filteredOrg.map((node) => (
            <OrgTreeNode
              key={node.id}
              node={node}
              depth={0}
              agentMap={agentMap}
              liveRunByAgent={liveRunByAgent}
              lastFailedByAgent={lastFailedByAgent}
              currentTaskByAgent={currentTaskByAgent}
              taskById={taskById}
            />
          ))}
        </div>
      )}

      {effectiveView === "org" && orgTree && orgTree.length > 0 && filteredOrg.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-8">
          {t("agents.noMatchFilter")}
        </p>
      )}

      {effectiveView === "org" && orgTree && orgTree.length === 0 && (
        <p className="text-sm text-muted-foreground text-center py-8">
          {t("agents.noOrgHierarchy")}
        </p>
      )}
    </div>
  );
}

/* ─── Two-line agent row ───────────────────────────────────────────── */

function AgentRow({
  agent,
  liveRun,
  lastError,
  currentTask,
  taskById,
}: {
  agent: Agent;
  liveRun?: { runId: string; liveCount: number; taskId?: string };
  lastError?: string;
  currentTask?: Task;
  taskById: Map<string, Task>;
}) {
  const { t } = useTranslation();
  const hbEnabled = isHeartbeatEnabled(agent);
  const hbLabel = hbEnabled
    ? t("agents.autoRun", { defaultValue: "Auto" })
    : t("agents.manual", { defaultValue: "Manual" });
  const adapterLabel = adapterLabels[agent.adapterType] ?? agent.adapterType;

  // Determine line 2 content
  let line2: React.ReactNode;
  if (liveRun) {
    // Working on a task
    const task = liveRun.taskId ? taskById.get(liveRun.taskId) : undefined;
    line2 = (
      <span className="text-sm text-muted-foreground truncate">
        {t("agents.workingOn", { defaultValue: "Working on:" })}{" "}
        <span className="text-foreground">
          {task ? `${task.identifier ?? ""} ${task.title}`.trim() : t("agents.runningTask", { defaultValue: "Running..." })}
        </span>
      </span>
    );
  } else if (agent.status === "error" && lastError) {
    line2 = (
      <span className="text-sm text-red-600 dark:text-red-400 truncate">
        {lastError}
      </span>
    );
  } else if (currentTask) {
    line2 = (
      <span className="text-sm text-muted-foreground truncate">
        {t("agents.workingOn", { defaultValue: "Working on:" })}{" "}
        <span className="text-foreground">{currentTask.identifier ?? ""} {currentTask.title}</span>
      </span>
    );
  } else {
    line2 = (
      <span className="text-sm text-muted-foreground">
        {hbLabel} · {adapterLabel}
        {agent.lastHeartbeatAt && <> · {relativeTime(agent.lastHeartbeatAt)}</>}
      </span>
    );
  }

  return (
    <Link
      to={agentUrl(agent)}
      className="flex items-center gap-3 px-4 py-3 hover:bg-accent/30 transition-colors no-underline text-inherit border-b border-border last:border-b-0"
    >
      {/* Status dot */}
      <span className="relative flex h-2.5 w-2.5 shrink-0">
        <span className={`absolute inline-flex h-full w-full rounded-full ${agentStatusDot[agent.status] ?? agentStatusDotDefault}`} />
      </span>

      {/* Two lines */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium truncate">{agent.name}</span>
          <span className="text-sm text-muted-foreground hidden sm:inline">
            {roleLabels[agent.role] ?? agent.role}
            {agent.title ? ` · ${agent.title}` : ""}
          </span>
        </div>
        <div className="mt-0.5 truncate">{line2}</div>
      </div>

      {/* Right side */}
      <div className="flex items-center gap-2 shrink-0">
        {liveRun && (
          <LiveRunIndicator
            agentRef={agentRouteRef(agent)}
            runId={liveRun.runId}
            liveCount={liveRun.liveCount}
          />
        )}
        <StatusBadge status={agent.status} />
      </div>
    </Link>
  );
}

/* ─── Org tree node ────────────────────────────────────────────────── */

function OrgTreeNode({
  node,
  depth,
  agentMap,
  liveRunByAgent,
  lastFailedByAgent,
  currentTaskByAgent,
  taskById,
}: {
  node: OrgNode;
  depth: number;
  agentMap: Map<string, Agent>;
  liveRunByAgent: Map<string, { runId: string; liveCount: number; taskId?: string }>;
  lastFailedByAgent: Map<string, string>;
  currentTaskByAgent: Map<string, Task>;
  taskById: Map<string, Task>;
}) {
  const agent = agentMap.get(node.id);

  return (
    <div style={{ paddingLeft: depth * 24 }}>
      {agent ? (
        <AgentRow
          agent={agent}
          liveRun={liveRunByAgent.get(node.id)}
          lastError={lastFailedByAgent.get(node.id)}
          currentTask={currentTaskByAgent.get(node.id)}
          taskById={taskById}
        />
      ) : (
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border last:border-b-0">
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className={`absolute inline-flex h-full w-full rounded-full ${agentStatusDot[node.status] ?? agentStatusDotDefault}`} />
          </span>
          <span className="text-sm font-medium">{node.name}</span>
          <span className="text-sm text-muted-foreground">{roleLabels[node.role] ?? node.role}</span>
          <StatusBadge status={node.status} />
        </div>
      )}
      {node.reports && node.reports.length > 0 && (
        <div className="border-l border-border/50 ml-4">
          {node.reports.map((child) => (
            <OrgTreeNode
              key={child.id}
              node={child}
              depth={depth + 1}
              agentMap={agentMap}
              liveRunByAgent={liveRunByAgent}
              lastFailedByAgent={lastFailedByAgent}
              currentTaskByAgent={currentTaskByAgent}
              taskById={taskById}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Live run indicator ───────────────────────────────────────────── */

function LiveRunIndicator({
  agentRef,
  runId,
  liveCount,
}: {
  agentRef: string;
  runId: string;
  liveCount: number;
}) {
  const { t } = useTranslation();
  return (
    <Link
      to={`/agents/${agentRef}/runs/${runId}`}
      className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-blue-500/10 hover:bg-blue-500/20 transition-colors no-underline"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="relative flex h-2 w-2">
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75" />
        <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500" />
      </span>
      <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400">
        {liveCount > 1 ? t("agents.liveCount", { count: liveCount }) : t("agents.live")}
      </span>
    </Link>
  );
}

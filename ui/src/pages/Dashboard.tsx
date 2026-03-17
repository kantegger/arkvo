import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "@/lib/router";
import { useQuery } from "@tanstack/react-query";
import { dashboardApi } from "../api/dashboard";
import { activityApi } from "../api/activity";
import { tasksApi } from "../api/tasks";
import { agentsApi } from "../api/agents";
import { projectsApi } from "../api/projects";
import { heartbeatsApi } from "../api/heartbeats";
import { useCompany } from "../context/CompanyContext";
import { useDialog } from "../context/DialogContext";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { queryKeys } from "../lib/queryKeys";
import { EmptyState } from "../components/EmptyState";
import { StatusIcon } from "../components/StatusIcon";
import { PriorityIcon } from "../components/PriorityIcon";
import { Identity } from "../components/Identity";
import { timeAgo } from "../lib/timeAgo";
import { cn, formatCents } from "../lib/utils";
import {
  Bot, LayoutDashboard,
  CheckCircle2, AlertTriangle, ShieldCheck, DollarSign,
  ChevronDown, PartyPopper, X,
  ArrowRight,
} from "lucide-react";
import { ActiveAgentsPanel } from "../components/ActiveAgentsPanel";
import { ChartCard, RunActivityChart, PriorityChart, TaskStatusChart, SuccessRateChart } from "../components/ActivityCharts";
import { PageSkeleton } from "../components/PageSkeleton";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import type { Agent, Task, DashboardSummary } from "@arkvo/shared";

/* ─── First-completion celebration banner ──────────────────────────── */

function FirstCompletionBanner({ companyId, tasks, companyCreatedAt }: { companyId: string; tasks: Task[]; companyCreatedAt: Date | string | null }) {
  const { t } = useTranslation();
  const storageKey = `arkvo-first-completion-${companyId}`;
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(storageKey) === "1"; } catch { return false; }
  });

  const companyBirthMs = companyCreatedAt ? new Date(companyCreatedAt).getTime() : 0;
  const doneTasks = tasks.filter((task) => {
    if (task.status !== "done") return false;
    const completedMs = task.completedAt ? new Date(task.completedAt).getTime() : 0;
    return completedMs > companyBirthMs;
  });
  const shouldShow = doneTasks.length >= 1 && doneTasks.length <= 3 && !dismissed;

  const dismiss = useCallback(() => {
    setDismissed(true);
    try { localStorage.setItem(storageKey, "1"); } catch { /* ignore */ }
  }, [storageKey]);

  if (!shouldShow) return null;

  const firstDone = doneTasks.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
  )[0];

  return (
    <div className="relative overflow-hidden rounded-md border border-green-300 bg-gradient-to-r from-green-50 to-emerald-50 px-5 py-4 dark:border-green-500/25 dark:from-green-950/60 dark:to-emerald-950/40">
      <div className="flex items-center gap-3">
        <PartyPopper className="h-5 w-5 text-green-600 dark:text-green-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-base font-medium text-green-900 dark:text-green-100">
            {t("dashboard.firstCompletion.title", { defaultValue: "First task completed!" })}
          </p>
          <p className="text-sm text-green-700 dark:text-green-300 truncate">
            {firstDone.title}
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="rounded p-1 text-green-600/60 hover:text-green-800 dark:text-green-400/60 dark:hover:text-green-200"
          aria-label={t("common.dismiss", { defaultValue: "Dismiss" })}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/* ─── Attention Strip ──────────────────────────────────────────────── */

function AttentionStrip({ data }: { data: DashboardSummary }) {
  const { t } = useTranslation();

  const items: Array<{
    key: string;
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: string | number;
    to: string;
    tone: "amber" | "red";
  }> = [];

  if (data.pendingApprovals > 0) {
    items.push({
      key: "approvals",
      icon: ShieldCheck,
      label: t("dashboard.attention.approvals", { defaultValue: "{{count}} need your approval", count: data.pendingApprovals }),
      value: data.pendingApprovals,
      to: "/approvals",
      tone: "amber",
    });
  }

  if (data.tasks.blocked > 0) {
    items.push({
      key: "blocked",
      icon: AlertTriangle,
      label: t("dashboard.attention.blocked", { defaultValue: "{{count}} blocked tasks", count: data.tasks.blocked }),
      value: data.tasks.blocked,
      to: "/tasks?status=blocked",
      tone: "red",
    });
  }

  if (data.costs.monthBudgetCents > 0 && data.costs.monthUtilizationPercent >= 70) {
    items.push({
      key: "budget",
      icon: DollarSign,
      label: t("dashboard.attention.budget", { defaultValue: "Budget at {{percent}}%", percent: data.costs.monthUtilizationPercent }),
      value: `${data.costs.monthUtilizationPercent}%`,
      to: "/costs",
      tone: data.costs.monthUtilizationPercent >= 90 ? "red" : "amber",
    });
  }

  if (data.agents.error > 0) {
    items.push({
      key: "errors",
      icon: AlertTriangle,
      label: t("dashboard.attention.agentErrors", { defaultValue: "{{count}} agents with errors", count: data.agents.error }),
      value: data.agents.error,
      to: "/agents/error",
      tone: "red",
    });
  }

  if (items.length === 0) {
    return (
      <div className="rounded-lg bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
        {t("dashboard.attention.allClear", { defaultValue: "All clear — nothing needs attention." })}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold">
        {t("dashboard.attention.title", { defaultValue: "Needs your attention" })}
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {items.map((item) => {
          const Icon = item.icon;
          const borderColor = item.tone === "red"
            ? "border-red-300 dark:border-red-500/30"
            : "border-amber-300 dark:border-amber-500/30";
          const bgColor = item.tone === "red"
            ? "bg-red-50 dark:bg-red-950/40"
            : "bg-amber-50 dark:bg-amber-950/40";
          const iconColor = item.tone === "red"
            ? "text-red-600 dark:text-red-400"
            : "text-amber-600 dark:text-amber-400";

          return (
            <Link
              key={item.key}
              to={item.to}
              className={cn(
                "flex items-center gap-3 rounded-lg border px-4 py-3 no-underline text-inherit transition-colors hover:opacity-80",
                borderColor, bgColor,
              )}
            >
              <Icon className={cn("h-5 w-5 shrink-0", iconColor)} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium">{item.label}</p>
              </div>
              <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

/* ─── KPI Summary Cards ────────────────────────────────────────────── */

function KPISummary({ data }: { data: DashboardSummary }) {
  const { t } = useTranslation();

  const cards = [
    {
      value: data.agents.active + data.agents.running + data.agents.paused + data.agents.error,
      label: t("dashboard.kpi.agents", { defaultValue: "Agents" }),
      detail: t("dashboard.kpi.agentsDetail", {
        defaultValue: "{{running}} running, {{paused}} paused",
        running: data.agents.running,
        paused: data.agents.paused,
      }),
      to: "/agents",
    },
    {
      value: data.tasks.inProgress,
      label: t("dashboard.kpi.tasksInProgress", { defaultValue: "In progress" }),
      detail: t("dashboard.kpi.tasksDetail", {
        defaultValue: "{{open}} open, {{blocked}} blocked",
        open: data.tasks.open,
        blocked: data.tasks.blocked,
      }),
      to: "/tasks",
    },
    {
      value: formatCents(data.costs.monthSpendCents),
      label: t("dashboard.kpi.monthSpend", { defaultValue: "Month spend" }),
      detail: data.costs.monthBudgetCents > 0
        ? t("dashboard.kpi.budgetDetail", {
            defaultValue: "{{percent}}% of {{budget}}",
            percent: data.costs.monthUtilizationPercent,
            budget: formatCents(data.costs.monthBudgetCents),
          })
        : t("dashboard.kpi.noBudget", { defaultValue: "No budget set" }),
      to: "/costs",
    },
    {
      value: data.pendingApprovals,
      label: t("dashboard.kpi.approvals", { defaultValue: "Pending approvals" }),
      detail: data.staleTasks > 0
        ? t("dashboard.kpi.staleTasks", { defaultValue: "{{count}} stale tasks", count: data.staleTasks })
        : t("dashboard.kpi.allGood", { defaultValue: "All up to date" }),
      to: "/approvals",
    },
  ];

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
      {cards.map((card) => (
        <Link
          key={card.label}
          to={card.to}
          className="rounded-lg border border-border px-5 py-4 no-underline text-inherit hover:bg-accent/30 transition-colors"
        >
          <p className="text-3xl font-bold tracking-tight">{card.value}</p>
          <p className="text-sm font-medium text-muted-foreground mt-1">{card.label}</p>
          <p className="text-sm text-muted-foreground/70 mt-0.5 hidden sm:block">{card.detail}</p>
        </Link>
      ))}
    </div>
  );
}

/* ─── Cost & Risk Summary ──────────────────────────────────────────── */

function CostRiskSummary({ data }: { data: DashboardSummary }) {
  const { t } = useTranslation();
  const pct = data.costs.monthUtilizationPercent;
  const hasBudget = data.costs.monthBudgetCents > 0;

  let riskLabel: string;
  let riskColor: string;
  if (!hasBudget) {
    riskLabel = t("dashboard.risk.noBudget", { defaultValue: "No budget set" });
    riskColor = "text-muted-foreground";
  } else if (pct >= 90) {
    riskLabel = t("dashboard.risk.over", { defaultValue: "Over budget" });
    riskColor = "text-red-600 dark:text-red-400";
  } else if (pct >= 70) {
    riskLabel = t("dashboard.risk.watch", { defaultValue: "Watch" });
    riskColor = "text-amber-600 dark:text-amber-400";
  } else {
    riskLabel = t("dashboard.risk.healthy", { defaultValue: "Healthy" });
    riskColor = "text-green-600 dark:text-green-400";
  }

  return (
    <Link
      to="/costs"
      className="flex items-center justify-between rounded-lg border border-border px-5 py-4 no-underline text-inherit hover:bg-accent/30 transition-colors"
    >
      <div>
        <p className="text-sm font-semibold">
          {t("dashboard.costRisk.title", { defaultValue: "Cost & Budget" })}
        </p>
        <p className="text-2xl font-bold mt-1">
          {formatCents(data.costs.monthSpendCents)}
          {hasBudget && (
            <span className="text-base font-normal text-muted-foreground ml-1">
              / {formatCents(data.costs.monthBudgetCents)}
            </span>
          )}
        </p>
      </div>
      <div className="text-right">
        <span className={cn("text-sm font-semibold", riskColor)}>{riskLabel}</span>
        {hasBudget && (
          <div className="w-24 mt-2">
            <div className="h-2 rounded-full bg-muted overflow-hidden">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-green-500",
                )}
                style={{ width: `${Math.min(pct, 100)}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </Link>
  );
}

/* ─── Recent Deliverables ──────────────────────────────────────────── */

function RecentDeliverables({ data }: { data: DashboardSummary }) {
  const { t } = useTranslation();
  const items = (data.weeklyDeliverables ?? []).slice(0, 5);

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold">
          {t("dashboard.deliverables.title", { defaultValue: "Completed this week" })}
        </h2>
        {items.length > 0 && (
          <Link to="/tasks?status=done" className="text-sm text-muted-foreground hover:text-foreground no-underline">
            {t("dashboard.seeAll", { defaultValue: "See all" })} →
          </Link>
        )}
      </div>
      {items.length === 0 ? (
        <div className="rounded-lg border border-border px-5 py-6 text-center">
          <CheckCircle2 className="h-6 w-6 text-muted-foreground/30 mx-auto mb-2" />
          <p className="text-sm text-muted-foreground">
            {t("dashboard.deliverables.empty", { defaultValue: "No tasks completed this week yet." })}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-border divide-y divide-border">
          {items.map((item) => (
            <Link
              key={item.id}
              to={`/tasks/${item.identifier ?? item.id}`}
              className="flex items-center gap-3 px-4 py-3 hover:bg-accent/30 transition-colors no-underline text-inherit"
            >
              <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm truncate">{item.title}</p>
                <div className="flex items-center gap-2 text-sm text-muted-foreground mt-0.5">
                  {item.identifier && <span className="font-mono text-xs">{item.identifier}</span>}
                  {item.agentName && <Identity name={item.agentName} size="sm" />}
                  {item.completedAt && <span className="text-xs">{timeAgo(item.completedAt)}</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── In Progress & Blocked ────────────────────────────────────────── */

function InProgressAndBlocked({ data, tasks, agents }: { data: DashboardSummary; tasks: Task[]; agents: Agent[] }) {
  const { t } = useTranslation();
  const agentMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of agents) m.set(a.id, a.name);
    return m;
  }, [agents]);

  const inProgress = useMemo(() =>
    tasks.filter((t) => t.status === "in_progress")
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 3),
    [tasks],
  );

  const blocked = (data.blockedTasks ?? []).slice(0, 3);

  if (inProgress.length === 0 && blocked.length === 0) return null;

  return (
    <div className="grid md:grid-cols-2 gap-6">
      {/* In Progress */}
      <div>
        <h2 className="text-base font-semibold mb-4">
          {t("dashboard.inProgress.title", { defaultValue: "In progress" })}
        </h2>
        {inProgress.length === 0 ? (
          <div className="rounded-lg border border-border px-5 py-6 text-center">
            <p className="text-sm text-muted-foreground">
              {t("dashboard.inProgress.empty", { defaultValue: "No tasks in progress." })}
            </p>
          </div>
        ) : (
          <div className="rounded-lg border border-border divide-y divide-border">
            {inProgress.map((task) => (
              <Link
                key={task.id}
                to={`/tasks/${task.identifier ?? task.id}`}
                className="flex items-center gap-3 px-4 py-3 hover:bg-accent/30 transition-colors no-underline text-inherit"
              >
                <StatusIcon status={task.status} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm truncate">{task.title}</p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                    {task.identifier && <span className="font-mono">{task.identifier}</span>}
                    {task.assigneeAgentId && agentMap.has(task.assigneeAgentId) && (
                      <Identity name={agentMap.get(task.assigneeAgentId)!} size="sm" />
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Blocked */}
      <div>
        <h2 className="text-base font-semibold mb-4">
          {t("dashboard.blocked.title", { defaultValue: "Blocked" })}
        </h2>
        {blocked.length === 0 ? (
          <div className="rounded-lg border border-border px-5 py-6 text-center">
            <p className="text-sm text-muted-foreground">
              {t("dashboard.blocked.empty", { defaultValue: "No blockers today." })}
            </p>
          </div>
        ) : (
          <div className="rounded-lg border border-border divide-y divide-border">
            {blocked.map((item) => (
              <Link
                key={item.id}
                to={`/tasks/${item.identifier ?? item.id}`}
                className="flex items-center gap-3 px-4 py-3 hover:bg-accent/30 transition-colors no-underline text-inherit"
              >
                <AlertTriangle className="h-4 w-4 text-red-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm truncate">{item.title}</p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                    {item.identifier && <span className="font-mono">{item.identifier}</span>}
                    {item.priority && <PriorityIcon priority={item.priority} />}
                    {item.agentName && <Identity name={item.agentName} size="sm" />}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Charts (collapsed) ───────────────────────────────────────────── */

function ChartsSection({ data, tasks, runs }: { data: DashboardSummary; tasks: Task[]; runs: unknown[] }) {
  const { t } = useTranslation();
  const CHARTS_KEY = "arkvo-dashboard-charts-open";
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(CHARTS_KEY) === "1"; } catch { return false; }
  });
  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    try { localStorage.setItem(CHARTS_KEY, next ? "1" : "0"); } catch { /* ignore */ }
  }, []);

  const costItems = data.costByAgent ?? [];
  const maxCost = Math.max(...costItems.map((i) => i.costCents), 1);
  const errorItems = data.errorCategoryStats ?? [];
  const errorTotal = errorItems.reduce((sum, i) => sum + i.count, 0);

  const categoryColors: Record<string, string> = {
    model_error: "bg-red-500",
    permission_denied: "bg-orange-500",
    budget_exceeded: "bg-yellow-500",
    missing_file: "bg-purple-500",
    timeout: "bg-blue-500",
    cancelled: "bg-gray-400",
    adapter_failed: "bg-pink-500",
    unknown: "bg-gray-500",
  };

  return (
    <Collapsible open={open} onOpenChange={handleOpenChange}>
      <CollapsibleTrigger className="flex items-center gap-2 w-full text-left group cursor-pointer py-2">
        <ChevronDown className={cn(
          "h-4 w-4 text-muted-foreground transition-transform",
          !open && "-rotate-90",
        )} />
        <span className="text-base font-semibold">
          {t("dashboard.charts.title", { defaultValue: "Detailed statistics" })}
        </span>
        <span className="text-sm text-muted-foreground ml-2">
          {t("dashboard.charts.subtitle", { defaultValue: "Charts, cost breakdown, error analysis" })}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="space-y-6 pt-4">
          {/* Charts */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <ChartCard title={t("dashboard.runActivity")} subtitle={t("dashboard.last14Days")}>
              <RunActivityChart runs={(runs ?? []) as any} />
            </ChartCard>
            <ChartCard title={t("dashboard.issuesByPriority")} subtitle={t("dashboard.last14Days")}>
              <PriorityChart tasks={tasks ?? []} />
            </ChartCard>
            <ChartCard title={t("dashboard.issuesByStatus")} subtitle={t("dashboard.last14Days")}>
              <TaskStatusChart tasks={tasks ?? []} />
            </ChartCard>
            <ChartCard title={t("dashboard.successRate")} subtitle={t("dashboard.last14Days")}>
              <SuccessRateChart runs={(runs ?? []) as any} />
            </ChartCard>
          </div>

          {/* Cost by Agent + Error Stats */}
          <div className="grid md:grid-cols-2 gap-6">
            {/* Cost by Agent */}
            <div>
              <h3 className="text-base font-semibold mb-3">
                {t("dashboard.costByAgent", { defaultValue: "Cost by agent" })}
              </h3>
              {costItems.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("dashboard.noCosts")}</p>
              ) : (
                <div className="space-y-3">
                  {costItems.map((item) => (
                    <div key={item.agentId ?? "unknown"} className="space-y-1">
                      <div className="flex items-center justify-between text-sm">
                        <span className="truncate">{item.agentName ?? t("dashboard.unknownAgent")}</span>
                        <span className="font-mono text-muted-foreground shrink-0 ml-2">{formatCents(item.costCents)}</span>
                      </div>
                      <div className="h-2 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-500 dark:bg-blue-400 rounded-full transition-all"
                          style={{ width: `${Math.max((item.costCents / maxCost) * 100, 2)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Error Stats */}
            <div>
              <h3 className="text-base font-semibold mb-3">
                {t("dashboard.errors.title", { defaultValue: "Reasons blocking delivery" })}
              </h3>
              {errorItems.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("dashboard.errors.empty", { defaultValue: "No failures this week." })}
                </p>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm text-muted-foreground">
                    {t("dashboard.errors.summary", { defaultValue: "{{count}} failures in the last 7 days", count: errorTotal })}
                  </p>
                  {errorItems.map((item) => (
                    <div key={item.category ?? "unknown"} className="flex items-center gap-2 text-sm">
                      <div className={cn("h-2.5 w-2.5 rounded-full shrink-0", categoryColors[item.category ?? "unknown"] ?? "bg-gray-500")} />
                      <span className="flex-1 truncate">
                        {t(`agents.errorCategory.${item.category ?? "unknown"}`)}
                      </span>
                      <span className="font-mono text-muted-foreground">{item.count}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

/* ─── Main Dashboard ───────────────────────────────────────────────── */

export function Dashboard() {
  const { t } = useTranslation();
  const { selectedCompanyId, companies } = useCompany();
  const { openOnboarding } = useDialog();
  const { setBreadcrumbs } = useBreadcrumbs();

  const { data: agents } = useQuery({
    queryKey: queryKeys.agents.list(selectedCompanyId!),
    queryFn: () => agentsApi.list(selectedCompanyId!),
    enabled: !!selectedCompanyId,
  });

  useEffect(() => {
    setBreadcrumbs([{ label: t("nav.dashboard") }]);
  }, [setBreadcrumbs]);

  const { data, isLoading, error } = useQuery({
    queryKey: queryKeys.dashboard(selectedCompanyId!),
    queryFn: () => dashboardApi.summary(selectedCompanyId!),
    enabled: !!selectedCompanyId,
  });

  const { data: tasks } = useQuery({
    queryKey: queryKeys.tasks.list(selectedCompanyId!),
    queryFn: () => tasksApi.list(selectedCompanyId!),
    enabled: !!selectedCompanyId,
  });

  const { data: runs } = useQuery({
    queryKey: queryKeys.heartbeats(selectedCompanyId!),
    queryFn: () => heartbeatsApi.list(selectedCompanyId!),
    enabled: !!selectedCompanyId,
  });

  if (!selectedCompanyId) {
    if (companies.length === 0) {
      return (
        <EmptyState
          icon={LayoutDashboard}
          message={t("dashboard.welcome")}
          action={t("dashboard.getStarted")}
          onAction={openOnboarding}
        />
      );
    }
    return (
      <EmptyState icon={LayoutDashboard} message={t("dashboard.noCompany")} />
    );
  }

  if (isLoading) {
    return <PageSkeleton variant="dashboard" />;
  }

  const hasNoAgents = agents !== undefined && agents.length === 0;

  return (
    <div className="space-y-8">
      {error && <p className="text-sm text-destructive">{error.message}</p>}

      {hasNoAgents && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-5 py-4 dark:border-amber-500/25 dark:bg-amber-950/60">
          <div className="flex items-center gap-3">
            <Bot className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
            <p className="text-sm text-amber-900 dark:text-amber-100">
              {t("dashboard.noAgents")}
            </p>
          </div>
          <button
            type="button"
            onClick={() => openOnboarding({ initialStep: 2, companyId: selectedCompanyId! })}
            className="text-sm font-medium text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-100 underline underline-offset-2 shrink-0"
          >
            {t("dashboard.createOneHere")}
          </button>
        </div>
      )}

      {tasks && tasks.length > 0 && (
        <FirstCompletionBanner
          companyId={selectedCompanyId!}
          tasks={tasks}
          companyCreatedAt={companies.find((c) => c.id === selectedCompanyId)?.createdAt ?? null}
        />
      )}

      {/* A. Attention Strip — what needs your action */}
      {data && <AttentionStrip data={data} />}

      {/* Active Agents (live runs) */}
      <ActiveAgentsPanel companyId={selectedCompanyId!} />

      {data && (
        <>
          {/* B. KPI Summary */}
          <KPISummary data={data} />

          {/* Two-column: Deliverables + Cost & Risk */}
          <div className="grid md:grid-cols-3 gap-6">
            <div className="md:col-span-2">
              <RecentDeliverables data={data} />
            </div>
            <div>
              <h2 className="text-base font-semibold mb-4">
                {t("dashboard.costRisk.heading", { defaultValue: "Cost & risk" })}
              </h2>
              <CostRiskSummary data={data} />
            </div>
          </div>

          {/* D. In Progress & Blocked */}
          <InProgressAndBlocked data={data} tasks={tasks ?? []} agents={agents ?? []} />

          {/* E. Charts — collapsed */}
          <ChartsSection data={data} tasks={tasks ?? []} runs={runs ?? []} />
        </>
      )}
    </div>
  );
}

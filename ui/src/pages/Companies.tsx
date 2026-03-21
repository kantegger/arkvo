import { useState, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "../context/CompanyContext";
import { useDialog } from "../context/DialogContext";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { companiesApi } from "../api/companies";
import { queryKeys } from "../lib/queryKeys";
import { formatCents } from "../lib/utils";
import { cn } from "../lib/utils";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Pencil,
  Check,
  X,
  Plus,
  MoreHorizontal,
  Trash2,
  Users,
  CircleDot,
  DollarSign,
  CheckCircle2,
  Activity,
  AlertTriangle,
  TrendingUp,
} from "lucide-react";

export function Companies() {
  const { t } = useTranslation();
  const {
    companies,
    selectedCompanyId,
    setSelectedCompanyId,
    loading,
    error,
  } = useCompany();
  const { openOnboarding } = useDialog();
  const { setBreadcrumbs } = useBreadcrumbs();
  const queryClient = useQueryClient();

  const { data: stats } = useQuery({
    queryKey: queryKeys.companies.stats,
    queryFn: () => companiesApi.stats(),
  });

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const editMutation = useMutation({
    mutationFn: ({ id, newName }: { id: string; newName: string }) =>
      companiesApi.update(id, { name: newName }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.companies.all });
      setEditingId(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => companiesApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.companies.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.companies.stats });
      setConfirmDeleteId(null);
    },
  });

  useEffect(() => {
    setBreadcrumbs([{ label: t("nav.companies") }]);
  }, [setBreadcrumbs, t]);

  // Aggregated totals across all active companies
  const totals = useMemo(() => {
    if (!stats) return null;
    const activeIds = new Set(companies.filter((c) => c.status !== "archived").map((c) => c.id));
    let totalAgents = 0, totalTasks = 0, totalSpend = 0, totalBudget = 0;
    let totalDone = 0, totalRunning = 0, totalFailed = 0;
    for (const c of companies) {
      if (!activeIds.has(c.id)) continue;
      const s = stats[c.id];
      if (s) {
        totalAgents += s.agentCount;
        totalTasks += s.taskCount;
        totalSpend += s.monthSpendCents;
        totalDone += s.weeklyDoneCount;
        totalRunning += s.runningAgents;
        totalFailed += s.weeklyFailedRuns;
      }
      totalBudget += c.budgetMonthlyCents;
    }
    return { totalAgents, totalTasks, totalSpend, totalBudget, totalDone, totalRunning, totalFailed };
  }, [stats, companies]);

  function startEdit(companyId: string, currentName: string) {
    setEditingId(companyId);
    setEditName(currentName);
  }

  function saveEdit() {
    if (!editingId || !editName.trim()) return;
    editMutation.mutate({ id: editingId, newName: editName.trim() });
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName("");
  }

  const activeCompanies = companies.filter((c) => c.status !== "archived");
  const archivedCompanies = companies.filter((c) => c.status === "archived");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <Button size="sm" onClick={() => openOnboarding()}>
          <Plus className="h-3.5 w-3.5 mr-1.5" />
          {t("companies.newCompany")}
        </Button>
      </div>

      <div className="h-6">
        {loading && <p className="text-sm text-muted-foreground">{t("companies.loading")}</p>}
        {error && <p className="text-sm text-destructive">{error.message}</p>}
      </div>

      {/* Portfolio summary bar */}
      {totals && activeCompanies.length > 1 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 border border-border rounded-lg p-4 bg-muted/20">
          <MiniStat icon={Users} label={t("companies.totalAgents")} value={totals.totalAgents} />
          <MiniStat icon={Activity} label={t("companies.runningNow")} value={totals.totalRunning} highlight={totals.totalRunning > 0 ? "green" : undefined} />
          <MiniStat icon={CircleDot} label={t("companies.totalTasks")} value={totals.totalTasks} />
          <MiniStat icon={CheckCircle2} label={t("companies.weeklyDone")} value={totals.totalDone} highlight={totals.totalDone > 0 ? "green" : undefined} />
          <MiniStat icon={DollarSign} label={t("companies.totalSpend")} value={formatCents(totals.totalSpend)} />
          <MiniStat icon={TrendingUp} label={t("companies.budgetUsed")} value={totals.totalBudget > 0 ? `${Math.round((totals.totalSpend / totals.totalBudget) * 100)}%` : "—"} />
          <MiniStat icon={AlertTriangle} label={t("companies.weeklyFailures")} value={totals.totalFailed} highlight={totals.totalFailed > 0 ? "red" : undefined} />
        </div>
      )}

      <div className="grid gap-4">
        {activeCompanies.map((company) => (
          <CompanyCard
            key={company.id}
            company={company}
            stats={stats?.[company.id]}
            selected={company.id === selectedCompanyId}
            isEditing={editingId === company.id}
            isConfirmingDelete={confirmDeleteId === company.id}
            editName={editName}
            onEditNameChange={setEditName}
            onSelect={() => setSelectedCompanyId(company.id)}
            onStartEdit={() => startEdit(company.id, company.name)}
            onSaveEdit={saveEdit}
            onCancelEdit={cancelEdit}
            onConfirmDelete={() => setConfirmDeleteId(company.id)}
            onCancelDelete={() => setConfirmDeleteId(null)}
            onDelete={() => deleteMutation.mutate(company.id)}
            editPending={editMutation.isPending}
            deletePending={deleteMutation.isPending}
          />
        ))}
      </div>

      {/* Archived companies */}
      {archivedCompanies.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-base font-semibold text-muted-foreground">
            {t("companies.archived")}
          </h3>
          <div className="grid gap-3">
            {archivedCompanies.map((company) => (
              <CompanyCard
                key={company.id}
                company={company}
                stats={stats?.[company.id]}
                selected={false}
                isEditing={false}
                isConfirmingDelete={confirmDeleteId === company.id}
                editName=""
                onEditNameChange={() => {}}
                onSelect={() => setSelectedCompanyId(company.id)}
                onStartEdit={() => {}}
                onSaveEdit={() => {}}
                onCancelEdit={() => {}}
                onConfirmDelete={() => setConfirmDeleteId(company.id)}
                onCancelDelete={() => setConfirmDeleteId(null)}
                onDelete={() => deleteMutation.mutate(company.id)}
                editPending={false}
                deletePending={deleteMutation.isPending}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MiniStat({ icon: Icon, label, value, highlight }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  highlight?: "green" | "red";
}) {
  return (
    <div className="flex items-center gap-2">
      <Icon className={cn("h-4 w-4 shrink-0", highlight === "green" ? "text-green-500" : highlight === "red" ? "text-red-500" : "text-muted-foreground")} />
      <div className="min-w-0">
        <span className={cn("font-bold text-base", highlight === "green" ? "text-green-600 dark:text-green-400" : highlight === "red" ? "text-red-600 dark:text-red-400" : "")}>{value}</span>
        <span className="text-sm text-muted-foreground ml-1.5 hidden sm:inline">{label}</span>
      </div>
    </div>
  );
}

function CompanyCard({
  company, stats, selected, isEditing, isConfirmingDelete,
  editName, onEditNameChange, onSelect, onStartEdit, onSaveEdit, onCancelEdit,
  onConfirmDelete, onCancelDelete, onDelete, editPending, deletePending,
}: {
  company: { id: string; name: string; description: string | null; status: string; budgetMonthlyCents: number; spentMonthlyCents: number; createdAt: Date };
  stats?: { agentCount: number; taskCount: number; monthSpendCents: number; weeklyDoneCount: number; runningAgents: number; weeklyFailedRuns: number };
  selected: boolean;
  isEditing: boolean;
  isConfirmingDelete: boolean;
  editName: string;
  onEditNameChange: (name: string) => void;
  onSelect: () => void;
  onStartEdit: () => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onConfirmDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
  editPending: boolean;
  deletePending: boolean;
}) {
  const { t } = useTranslation();
  const agentCount = stats?.agentCount ?? 0;
  const taskCount = stats?.taskCount ?? 0;
  const monthSpend = stats?.monthSpendCents ?? 0;
  const weeklyDone = stats?.weeklyDoneCount ?? 0;
  const runningAgents = stats?.runningAgents ?? 0;
  const weeklyFailed = stats?.weeklyFailedRuns ?? 0;
  const budgetPct =
    company.budgetMonthlyCents > 0
      ? Math.round((monthSpend / company.budgetMonthlyCents) * 100)
      : 0;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group text-left bg-card border rounded-lg p-5 transition-colors cursor-pointer ${
        selected
          ? "border-primary ring-1 ring-primary"
          : "border-border hover:border-muted-foreground/30"
      }`}
    >
      {/* Header row: name + menu */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          {isEditing ? (
            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              <Input
                value={editName}
                onChange={(e) => onEditNameChange(e.target.value)}
                className="h-7 text-sm"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSaveEdit();
                  if (e.key === "Escape") onCancelEdit();
                }}
              />
              <Button variant="ghost" size="icon-xs" onClick={onSaveEdit} disabled={editPending}>
                <Check className="h-3.5 w-3.5 text-green-500" />
              </Button>
              <Button variant="ghost" size="icon-xs" onClick={onCancelEdit}>
                <X className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h3 className="font-semibold text-base">{company.name}</h3>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  company.status === "active"
                    ? "bg-green-500/10 text-green-600 dark:text-green-400"
                    : company.status === "paused"
                      ? "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {t(`status.${company.status}`, { defaultValue: company.status })}
              </span>
              {runningAgents > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-green-500/10 px-2 py-0.5 text-[11px] font-medium text-green-600 dark:text-green-400">
                  <Activity className="h-3 w-3" />
                  {runningAgents}
                </span>
              )}
              {company.status !== "archived" && (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="text-muted-foreground opacity-0 group-hover:opacity-100"
                  onClick={(e) => { e.stopPropagation(); onStartEdit(); }}
                >
                  <Pencil className="h-3 w-3" />
                </Button>
              )}
            </div>
          )}
          {company.description && !isEditing && (
            <p className="text-sm text-muted-foreground mt-1 line-clamp-2">
              {company.description}
            </p>
          )}
        </div>

        {/* Three-dot menu */}
        <div onClick={(e) => e.stopPropagation()}>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground opacity-0 group-hover:opacity-100 data-[state=open]:opacity-100"
              >
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {company.status !== "archived" && (
                <>
                  <DropdownMenuItem onClick={onStartEdit}>
                    <Pencil className="h-3.5 w-3.5" />
                    {t("companies.rename")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuItem variant="destructive" onClick={onConfirmDelete}>
                <Trash2 className="h-3.5 w-3.5" />
                {t("companies.deleteCompany")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Key metrics row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-5">
        <div>
          <div className="text-2xl font-bold">{agentCount}</div>
          <div className="text-sm text-muted-foreground flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" />
            {t("companies.totalAgents")}
            {runningAgents > 0 && (
              <span className="text-green-600 dark:text-green-400 font-medium">
                ({runningAgents} {t("companies.runningNow")})
              </span>
            )}
          </div>
        </div>
        <div>
          <div className="text-2xl font-bold">{taskCount}</div>
          <div className="text-sm text-muted-foreground flex items-center gap-1.5">
            <CircleDot className="h-3.5 w-3.5" />
            {t("companies.totalTasks")}
          </div>
        </div>
        <div>
          <div className="text-2xl font-bold">{formatCents(monthSpend)}</div>
          <div className="text-sm text-muted-foreground flex items-center gap-1.5">
            <DollarSign className="h-3.5 w-3.5" />
            {company.budgetMonthlyCents > 0
              ? <>{t("companies.budgetUsed")} ({budgetPct}%)</>
              : t("companies.unlimitedBudget")}
          </div>
        </div>
        <div>
          <div className={cn(
            "text-2xl font-bold",
            weeklyDone > 0 ? "text-green-600 dark:text-green-400" : "",
          )}>{weeklyDone}</div>
          <div className="text-sm text-muted-foreground flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {t("companies.weeklyDone")}
            {weeklyFailed > 0 && (
              <span className="text-red-500 font-medium flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" />
                {weeklyFailed}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Budget utilization bar */}
      {company.budgetMonthlyCents > 0 && (
        <div className="mt-4">
          <div className="h-2 bg-muted rounded-full overflow-hidden">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                budgetPct >= 90 ? "bg-red-500" : budgetPct >= 70 ? "bg-yellow-500" : "bg-blue-500 dark:bg-blue-400",
              )}
              style={{ width: `${Math.min(budgetPct, 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {isConfirmingDelete && (
        <div
          className="mt-4 flex items-center justify-between bg-destructive/5 border border-destructive/20 rounded-md px-4 py-3"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="text-sm text-destructive font-medium">
            {t("companies.deleteConfirmation")}
          </p>
          <div className="flex items-center gap-2 ml-4 shrink-0">
            <Button variant="ghost" size="sm" onClick={onCancelDelete} disabled={deletePending}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" size="sm" onClick={onDelete} disabled={deletePending}>
              {deletePending ? t("companies.deleting") : t("common.delete")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

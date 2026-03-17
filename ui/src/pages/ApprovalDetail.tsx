import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams, useSearchParams } from "@/lib/router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { approvalsApi } from "../api/approvals";
import { agentsApi } from "../api/agents";
import { useCompany } from "../context/CompanyContext";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { queryKeys } from "../lib/queryKeys";
import { StatusBadge } from "../components/StatusBadge";
import { Identity } from "../components/Identity";
import { typeLabel, typeIcon, defaultTypeIcon, ApprovalPayloadRenderer } from "../components/ApprovalPayload";
import { PageSkeleton } from "../components/PageSkeleton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, ChevronRight, Sparkles, MessageSquare } from "lucide-react";
import type { ApprovalComment } from "@arkvo/shared";
import { MarkdownBody } from "../components/MarkdownBody";

type ActionMode = null | "approve" | "reject" | "revision";

export function ApprovalDetail() {
  const { t } = useTranslation();
  const { approvalId } = useParams<{ approvalId: string }>();
  const { selectedCompanyId, setSelectedCompanyId } = useCompany();
  const { setBreadcrumbs } = useBreadcrumbs();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [commentBody, setCommentBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showRawPayload, setShowRawPayload] = useState(false);
  const [actionMode, setActionMode] = useState<ActionMode>(null);
  const [decisionNote, setDecisionNote] = useState("");

  const { data: approval, isLoading } = useQuery({
    queryKey: queryKeys.approvals.detail(approvalId!),
    queryFn: () => approvalsApi.get(approvalId!),
    enabled: !!approvalId,
  });
  const resolvedCompanyId = approval?.companyId ?? selectedCompanyId;

  const { data: comments } = useQuery({
    queryKey: queryKeys.approvals.comments(approvalId!),
    queryFn: () => approvalsApi.listComments(approvalId!),
    enabled: !!approvalId,
  });

  const { data: linkedTasks } = useQuery({
    queryKey: queryKeys.approvals.tasks(approvalId!),
    queryFn: () => approvalsApi.listTasks(approvalId!),
    enabled: !!approvalId,
  });

  const { data: agents } = useQuery({
    queryKey: queryKeys.agents.list(resolvedCompanyId ?? ""),
    queryFn: () => agentsApi.list(resolvedCompanyId ?? ""),
    enabled: !!resolvedCompanyId,
  });

  useEffect(() => {
    if (!approval?.companyId || approval.companyId === selectedCompanyId) return;
    setSelectedCompanyId(approval.companyId, { source: "route_sync" });
  }, [approval?.companyId, selectedCompanyId, setSelectedCompanyId]);

  const agentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const agent of agents ?? []) map.set(agent.id, agent.name);
    return map;
  }, [agents]);

  useEffect(() => {
    setBreadcrumbs([
      { label: "Approvals", href: "/approvals" },
      { label: approval?.id?.slice(0, 8) ?? approvalId ?? "Approval" },
    ]);
  }, [setBreadcrumbs, approval, approvalId]);

  const refresh = () => {
    if (!approvalId) return;
    queryClient.invalidateQueries({ queryKey: queryKeys.approvals.detail(approvalId) });
    queryClient.invalidateQueries({ queryKey: queryKeys.approvals.comments(approvalId) });
    queryClient.invalidateQueries({ queryKey: queryKeys.approvals.tasks(approvalId) });
    if (approval?.companyId) {
      queryClient.invalidateQueries({ queryKey: queryKeys.approvals.list(approval.companyId) });
      queryClient.invalidateQueries({
        queryKey: queryKeys.approvals.list(approval.companyId, "pending"),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.agents.list(approval.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(approval.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.sidebarBadges(approval.companyId) });
    }
  };

  const resetAction = () => { setActionMode(null); setDecisionNote(""); };

  const approveMutation = useMutation({
    mutationFn: (note?: string) => approvalsApi.approve(approvalId!, note || undefined),
    onSuccess: () => {
      setError(null);
      resetAction();
      refresh();
      navigate(`/approvals/${approvalId}?resolved=approved`, { replace: true });
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Approve failed"),
  });

  const rejectMutation = useMutation({
    mutationFn: (note?: string) => approvalsApi.reject(approvalId!, note || undefined),
    onSuccess: () => {
      setError(null);
      resetAction();
      refresh();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Reject failed"),
  });

  const revisionMutation = useMutation({
    mutationFn: (note?: string) => approvalsApi.requestRevision(approvalId!, note || undefined),
    onSuccess: () => {
      setError(null);
      resetAction();
      refresh();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Revision request failed"),
  });

  const resubmitMutation = useMutation({
    mutationFn: () => approvalsApi.resubmit(approvalId!),
    onSuccess: () => {
      setError(null);
      refresh();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Resubmit failed"),
  });

  const addCommentMutation = useMutation({
    mutationFn: () => approvalsApi.addComment(approvalId!, commentBody.trim()),
    onSuccess: () => {
      setCommentBody("");
      setError(null);
      refresh();
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Comment failed"),
  });

  const deleteAgentMutation = useMutation({
    mutationFn: (agentId: string) => agentsApi.remove(agentId),
    onSuccess: () => {
      setError(null);
      refresh();
      if (resolvedCompanyId) {
        queryClient.invalidateQueries({ queryKey: ["license", resolvedCompanyId] });
      }
      navigate("/approvals");
    },
    onError: (err) => setError(err instanceof Error ? err.message : "Delete failed"),
  });

  if (isLoading) return <PageSkeleton variant="detail" />;
  if (!approval) return <p className="text-sm text-muted-foreground">Approval not found.</p>;

  const payload = approval.payload as Record<string, unknown>;
  const linkedAgentId = typeof payload.agentId === "string" ? payload.agentId : null;
  const isActionable = approval.status === "pending" || approval.status === "revision_requested";
  const TypeIcon = typeIcon[approval.type] ?? defaultTypeIcon;
  const showApprovedBanner = searchParams.get("resolved") === "approved" && approval.status === "approved";
  const primaryLinkedTask = linkedTasks?.[0] ?? null;
  const resolvedCta =
    primaryLinkedTask
      ? {
          label:
            (linkedTasks?.length ?? 0) > 1
              ? "Review linked tasks"
              : "Review linked task",
          to: `/tasks/${primaryLinkedTask.identifier ?? primaryLinkedTask.id}`,
        }
      : linkedAgentId
        ? {
            label: "Open hired agent",
            to: `/agents/${linkedAgentId}`,
          }
        : {
            label: "Back to approvals",
            to: "/approvals",
          };

  return (
    <div className="space-y-6 max-w-3xl">
      {showApprovedBanner && (
        <div className="border border-green-300 dark:border-green-700/40 bg-green-50 dark:bg-green-900/20 rounded-lg px-4 py-3 animate-in fade-in zoom-in-95 duration-300">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <div className="relative mt-0.5">
                <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-300" />
                <Sparkles className="h-3 w-3 text-green-500 dark:text-green-200 absolute -right-2 -top-1 animate-pulse" />
              </div>
              <div>
                <p className="text-sm text-green-800 dark:text-green-100 font-medium">{t("approvals.confirmed")}</p>
                <p className="text-xs text-green-700 dark:text-green-200/90">
                  Requesting agent was notified to review this approval and linked tasks.
                </p>
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              className="border-green-400 dark:border-green-600/50 text-green-800 dark:text-green-100 hover:bg-green-100 dark:hover:bg-green-900/30"
              onClick={() => navigate(resolvedCta.to)}
            >
              {resolvedCta.label}
            </Button>
          </div>
        </div>
      )}
      <div className="border border-border rounded-lg p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TypeIcon className="h-5 w-5 text-muted-foreground shrink-0" />
            <div>
              <h2 className="text-lg font-semibold">{typeLabel[approval.type] ?? approval.type.replace(/_/g, " ")}</h2>
              <p className="text-xs text-muted-foreground font-mono">{approval.id}</p>
            </div>
          </div>
          <StatusBadge status={approval.status} />
        </div>
        <div className="text-sm space-y-1">
          {approval.requestedByAgentId && (
            <div className="flex items-center gap-2">
              <span className="text-muted-foreground text-xs">{t("approvals.requestedBy")}</span>
              <Identity
                name={agentNameById.get(approval.requestedByAgentId) ?? approval.requestedByAgentId.slice(0, 8)}
                size="sm"
              />
            </div>
          )}
          <ApprovalPayloadRenderer type={approval.type} payload={payload} />
          <button
            type="button"
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors mt-2"
            onClick={() => setShowRawPayload((v) => !v)}
          >
            <ChevronRight className={`h-3 w-3 transition-transform ${showRawPayload ? "rotate-90" : ""}`} />
            See full request
          </button>
          {showRawPayload && (
            <pre className="text-xs bg-muted/40 rounded-md p-3 overflow-x-auto">
              {JSON.stringify(payload, null, 2)}
            </pre>
          )}
          {approval.decisionNote && (
            <div className="mt-2 rounded-md border border-border/60 bg-muted/30 px-3 py-2">
              <span className="text-xs font-medium text-muted-foreground">{t("approvals.decisionNote")}</span>
              <p className="text-sm mt-0.5">{approval.decisionNote}</p>
              {approval.decidedAt && (
                <span className="text-[11px] text-muted-foreground">
                  {new Date(approval.decidedAt).toLocaleString()}
                </span>
              )}
            </div>
          )}
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        {linkedTasks && linkedTasks.length > 0 && (
          <div className="pt-2 border-t border-border/60">
            <p className="text-xs text-muted-foreground mb-1.5">{t("approvals.linkedTasks")}</p>
            <div className="space-y-1.5">
              {linkedTasks.map((task) => (
                <Link
                  key={task.id}
                  to={`/tasks/${task.identifier ?? task.id}`}
                  className="block text-xs rounded border border-border/70 px-2 py-1.5 hover:bg-accent/20"
                >
                  <span className="font-mono text-muted-foreground mr-2">
                    {task.identifier ?? task.id.slice(0, 8)}
                  </span>
                  <span>{task.title}</span>
                </Link>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">
              Linked tasks remain open until the requesting agent follows up and closes them.
            </p>
          </div>
        )}
        {/* Action buttons — click to expand decision note panel */}
        {isActionable && !actionMode && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              className="bg-green-700 hover:bg-green-600 text-white"
              onClick={() => setActionMode("approve")}
            >
              {t("approvals.approve")}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setActionMode("reject")}
            >
              {t("approvals.reject")}
            </Button>
            {approval.status === "pending" && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setActionMode("revision")}
              >
                {t("approvals.requestRevision")}
              </Button>
            )}
          </div>
        )}

        {/* Expanded decision note panel */}
        {actionMode && (
          <div className="border border-border/60 rounded-md p-3 space-y-2 bg-muted/20 animate-in fade-in slide-in-from-top-1 duration-200">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-sm font-medium">
                {actionMode === "approve" && t("approvals.confirmApprove")}
                {actionMode === "reject" && t("approvals.confirmReject")}
                {actionMode === "revision" && t("approvals.confirmRevision")}
              </span>
            </div>
            <Textarea
              value={decisionNote}
              onChange={(e) => setDecisionNote(e.target.value)}
              placeholder={t("approvals.decisionNotePlaceholder")}
              rows={2}
              className="text-sm"
              autoFocus
            />
            <div className="flex items-center gap-2">
              {actionMode === "approve" && (
                <Button
                  size="sm"
                  className="bg-green-700 hover:bg-green-600 text-white"
                  onClick={() => approveMutation.mutate(decisionNote.trim())}
                  disabled={approveMutation.isPending}
                >
                  {approveMutation.isPending ? t("approvals.approving") : t("approvals.approve")}
                </Button>
              )}
              {actionMode === "reject" && (
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={() => rejectMutation.mutate(decisionNote.trim())}
                  disabled={rejectMutation.isPending}
                >
                  {rejectMutation.isPending ? t("approvals.rejecting") : t("approvals.reject")}
                </Button>
              )}
              {actionMode === "revision" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => revisionMutation.mutate(decisionNote.trim())}
                  disabled={revisionMutation.isPending}
                >
                  {revisionMutation.isPending ? t("approvals.requesting") : t("approvals.requestRevision")}
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={resetAction}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        )}

        {/* Resubmit / Delete actions (non-decision-note flows) */}
        {approval.status === "revision_requested" && !actionMode && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => resubmitMutation.mutate()}
            disabled={resubmitMutation.isPending}
          >
            {t("approvals.markResubmitted")}
          </Button>
        )}
        {approval.status === "rejected" && approval.type === "hire_agent" && linkedAgentId && (
          <Button
            size="sm"
            variant="outline"
            className="text-destructive border-destructive/40"
            onClick={() => {
              if (!window.confirm(t("approvals.deleteAgentConfirm"))) return;
              deleteAgentMutation.mutate(linkedAgentId);
            }}
            disabled={deleteAgentMutation.isPending}
          >
            {t("approvals.deleteDisapprovedAgent")}
          </Button>
        )}
      </div>

      <div className="border border-border rounded-lg p-4 space-y-3">
        <h3 className="text-sm font-medium">Comments ({comments?.length ?? 0})</h3>
        <div className="space-y-2">
          {(comments ?? []).map((comment: ApprovalComment) => (
            <div key={comment.id} className="border border-border/60 rounded-md p-3">
              <div className="flex items-center justify-between mb-1">
                {comment.authorAgentId ? (
                  <Link to={`/agents/${comment.authorAgentId}`} className="hover:underline">
                    <Identity
                      name={agentNameById.get(comment.authorAgentId) ?? comment.authorAgentId.slice(0, 8)}
                      size="sm"
                    />
                  </Link>
                ) : (
                  <Identity name="Board" size="sm" />
                )}
                <span className="text-xs text-muted-foreground">
                  {new Date(comment.createdAt).toLocaleString()}
                </span>
              </div>
              <MarkdownBody className="text-sm">{comment.body}</MarkdownBody>
            </div>
          ))}
        </div>
        <Textarea
          value={commentBody}
          onChange={(e) => setCommentBody(e.target.value)}
          placeholder="Add a comment..."
          rows={3}
        />
        <div className="flex justify-end">
          <Button
            size="sm"
            onClick={() => addCommentMutation.mutate()}
            disabled={!commentBody.trim() || addCommentMutation.isPending}
          >
            {addCommentMutation.isPending ? "Posting…" : "Post comment"}
          </Button>
        </div>
      </div>
    </div>
  );
}

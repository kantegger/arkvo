import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CheckCircle2, XCircle, Clock, ArrowRight } from "lucide-react";
import { Link } from "@/lib/router";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Identity } from "./Identity";
import { useTypeLabel, typeIcon, defaultTypeIcon, useConsequenceText, ApprovalPayloadRenderer } from "./ApprovalPayload";
import { timeAgo } from "../lib/timeAgo";
import { cn } from "../lib/utils";
import type { Approval, Agent } from "@arkvo/shared";

function statusIcon(status: string) {
  if (status === "approved") return <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-400" />;
  if (status === "rejected") return <XCircle className="h-4 w-4 text-red-600 dark:text-red-400" />;
  if (status === "revision_requested") return <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
  if (status === "pending") return <Clock className="h-4 w-4 text-yellow-600 dark:text-yellow-400" />;
  return null;
}

const statusLabelKey: Record<string, string> = {
  approved: "approvals.status.approved",
  rejected: "approvals.status.rejected",
  revision_requested: "approvals.status.revisionRequested",
  pending: "approvals.status.pending",
};

export function ApprovalCard({
  approval,
  requesterAgent,
  onApprove,
  onReject,
  onOpen,
  detailLink,
  isPending,
}: {
  approval: Approval;
  requesterAgent: Agent | null;
  onApprove: (note?: string) => void;
  onReject: (note?: string) => void;
  onOpen?: () => void;
  detailLink?: string;
  isPending: boolean;
}) {
  const { t } = useTranslation();
  const typeLabels = useTypeLabel();
  const Icon = typeIcon[approval.type] ?? defaultTypeIcon;
  const label = typeLabels[approval.type] ?? approval.type;
  const consequence = useConsequenceText(approval.type, approval.payload);
  const isActionable = approval.status === "pending" || approval.status === "revision_requested";

  return (
    <div className="border border-border rounded-lg p-5 space-y-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Icon className="h-5 w-5 text-muted-foreground shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-base font-semibold">{label}</p>
            {requesterAgent && (
              <p className="text-sm text-muted-foreground mt-0.5">
                {t("approvals.requestedBy", { defaultValue: "Requested by" })}{" "}
                <Identity name={requesterAgent.name} size="sm" className="inline-flex" />
                <span className="ml-2">{timeAgo(approval.createdAt)}</span>
              </p>
            )}
            {!requesterAgent && (
              <p className="text-sm text-muted-foreground mt-0.5">{timeAgo(approval.createdAt)}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {statusIcon(approval.status)}
          <span className="text-sm text-muted-foreground capitalize">
            {t(statusLabelKey[approval.status] ?? "", { defaultValue: approval.status })}
          </span>
        </div>
      </div>

      {/* Payload details */}
      <ApprovalPayloadRenderer type={approval.type} payload={approval.payload} />

      {/* Consequence — only for actionable approvals */}
      {isActionable && (
        <div className="rounded-md bg-muted/50 px-4 py-3 space-y-1 text-sm">
          <p>
            <span className="font-medium text-green-700 dark:text-green-400">
              {t("approvals.ifApprove", { defaultValue: "If approved:" })}
            </span>{" "}
            {consequence.approve}
          </p>
          <p>
            <span className="font-medium text-red-700 dark:text-red-400">
              {t("approvals.ifReject", { defaultValue: "If rejected:" })}
            </span>{" "}
            {consequence.reject}
          </p>
        </div>
      )}

      {/* Previous decision note */}
      {approval.decisionNote && (
        <div className="text-sm text-muted-foreground italic border-t border-border pt-3">
          {t("approvals.decisionNote", { defaultValue: "Decision note" })}: {approval.decisionNote}
        </div>
      )}

      {/* Actions */}
      <CardActions
        approval={approval}
        onApprove={onApprove}
        onReject={onReject}
        isPending={isPending}
      />

      {/* Detail link */}
      {(detailLink || onOpen) && (
        <div>
          {detailLink ? (
            <Link
              to={detailLink}
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground no-underline"
            >
              {t("approvals.viewDetails")} <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={onOpen}
              className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              {t("approvals.viewDetails")} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function CardActions({
  approval,
  onApprove,
  onReject,
  isPending,
}: {
  approval: Approval;
  onApprove: (note?: string) => void;
  onReject: (note?: string) => void;
  isPending: boolean;
}) {
  const { t } = useTranslation();
  const [note, setNote] = useState("");

  if (approval.status !== "pending" && approval.status !== "revision_requested") return null;

  return (
    <div className="border-t border-border pt-4 space-y-3">
      {/* Note input — always visible */}
      <Textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t("approvals.decisionNotePlaceholder")}
        rows={2}
        className="text-sm"
      />

      {/* Action buttons — prominent */}
      <div className="flex gap-3">
        <Button
          className="bg-green-700 hover:bg-green-600 text-white flex-1 sm:flex-none"
          onClick={() => onApprove(note.trim() || undefined)}
          disabled={isPending}
        >
          {t("approvals.approve")}
        </Button>
        <Button
          variant="destructive"
          className="flex-1 sm:flex-none"
          onClick={() => onReject(note.trim() || undefined)}
          disabled={isPending}
        >
          {t("approvals.reject")}
        </Button>
      </div>
    </div>
  );
}

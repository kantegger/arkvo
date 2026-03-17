import { useTranslation } from "react-i18next";
import { UserPlus, Lightbulb, ShieldCheck } from "lucide-react";

export const typeIcon: Record<string, typeof UserPlus> = {
  hire_agent: UserPlus,
  approve_ceo_strategy: Lightbulb,
};

export const defaultTypeIcon = ShieldCheck;

/** Business-language label for approval types */
export function useTypeLabel(): Record<string, string> {
  const { t } = useTranslation();
  return {
    hire_agent: t("approvals.type.hireAgent", { defaultValue: "Hire a new agent" }),
    approve_ceo_strategy: t("approvals.type.ceoStrategy", { defaultValue: "CEO strategy proposal" }),
  };
}

/** Human-readable consequence text */
export function useConsequenceText(type: string, payload: Record<string, unknown>): { approve: string; reject: string } {
  const { t } = useTranslation();
  if (type === "hire_agent") {
    const name = payload.name ? String(payload.name) : "—";
    const role = payload.role ? String(payload.role) : "";
    const approveText = role
      ? t("approvals.consequence.hireApprove", {
          defaultValue: "Will create agent \"{{name}}\" with role {{role}}",
          name,
          role,
        })
      : t("approvals.consequence.hireApproveNoRole", {
          defaultValue: "Will create agent \"{{name}}\"",
          name,
        });
    return {
      approve: approveText,
      reject: t("approvals.consequence.hireReject", {
        defaultValue: "The requesting task will remain blocked",
      }),
    };
  }
  if (type === "approve_ceo_strategy") {
    return {
      approve: t("approvals.consequence.strategyApprove", {
        defaultValue: "CEO will proceed with the proposed strategy",
      }),
      reject: t("approvals.consequence.strategyReject", {
        defaultValue: "CEO will reconsider the approach",
      }),
    };
  }
  return {
    approve: t("approvals.consequence.genericApprove", {
      defaultValue: "Approval will be processed",
    }),
    reject: t("approvals.consequence.genericReject", {
      defaultValue: "Request will be declined",
    }),
  };
}

// Keep typeLabel as a static export for backward compatibility
export const typeLabel: Record<string, string> = {
  hire_agent: "Hire Agent",
  approve_ceo_strategy: "CEO Strategy",
};

function PayloadField({ label, value }: { label: string; value: unknown }) {
  if (!value) return null;
  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground w-20 sm:w-24 shrink-0 text-sm">{label}</span>
      <span className="text-sm">{String(value)}</span>
    </div>
  );
}

export function HireAgentPayload({ payload }: { payload: Record<string, unknown> }) {
  return (
    <div className="space-y-2 text-sm">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground w-20 sm:w-24 shrink-0 text-sm">Name</span>
        <span className="font-medium">{String(payload.name ?? "—")}</span>
      </div>
      <PayloadField label="Role" value={payload.role} />
      <PayloadField label="Title" value={payload.title} />
      {!!payload.adapterType && (
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground w-20 sm:w-24 shrink-0 text-sm">Adapter</span>
          <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">
            {String(payload.adapterType)}
          </span>
        </div>
      )}
    </div>
  );
}

export function CeoStrategyPayload({ payload }: { payload: Record<string, unknown> }) {
  const plan = payload.plan ?? payload.description ?? payload.strategy ?? payload.text;
  return (
    <div className="space-y-2 text-sm">
      <PayloadField label="Title" value={payload.title} />
      {!!plan && (
        <div className="rounded-md bg-muted/40 px-3 py-2 text-sm text-muted-foreground whitespace-pre-wrap max-h-48 overflow-y-auto">
          {String(plan)}
        </div>
      )}
      {!plan && (
        <pre className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground overflow-x-auto max-h-48">
          {JSON.stringify(payload, null, 2)}
        </pre>
      )}
    </div>
  );
}

export function ApprovalPayloadRenderer({ type, payload }: { type: string; payload: Record<string, unknown> }) {
  if (type === "hire_agent") return <HireAgentPayload payload={payload} />;
  return <CeoStrategyPayload payload={payload} />;
}

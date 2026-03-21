import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { Webhook, WebhookDelivery } from "@arkvo/shared";
import { useCompany } from "../context/CompanyContext";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { webhooksApi } from "../api/webhooks";
import { queryKeys } from "../lib/queryKeys";
import { Button } from "@/components/ui/button";
import { cn } from "../lib/utils";
import { timeAgo } from "../lib/timeAgo";
import {
  Webhook as WebhookIcon,
  Plus,
  Trash2,
  Play,
  RotateCcw,
  ChevronDown,
  ChevronRight,
  Check,
  X,
  Eye,
  EyeOff,
} from "lucide-react";

const COMMON_EVENT_KEYS = [
  { labelKey: "webhooks.allEvents", value: "*" },
  { labelKey: "webhooks.tasks", value: "task.*" },
  { labelKey: "webhooks.agents", value: "agent.*" },
  { labelKey: "webhooks.approvals", value: "approval.*" },
  { labelKey: "webhooks.heartbeatRuns", value: "heartbeat.*" },
  { labelKey: "webhooks.projects", value: "project.*" },
  { labelKey: "webhooks.goals", value: "goal.*" },
  { labelKey: "webhooks.costs", value: "cost.*" },
];

export function Webhooks() {
  const { t } = useTranslation();
  const { selectedCompany, selectedCompanyId } = useCompany();
  const { setBreadcrumbs } = useBreadcrumbs();
  const queryClient = useQueryClient();
  const companyId = selectedCompanyId ?? "";

  useEffect(() => {
    setBreadcrumbs([{ label: t("nav.webhooks") }]);
    return () => setBreadcrumbs([]);
  }, [setBreadcrumbs]);

  const { data: webhooks, isLoading } = useQuery({
    queryKey: queryKeys.webhooks.list(companyId),
    queryFn: () => webhooksApi.list(companyId),
    enabled: !!companyId,
  });

  const [creating, setCreating] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (!selectedCompany) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">{t("nav.webhooks")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("webhooks.description")}
          </p>
        </div>
        <Button size="sm" onClick={() => setCreating(true)} disabled={creating}>
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          {t("webhooks.addWebhook")}
        </Button>
      </div>

      {creating && (
        <WebhookForm
          companyId={companyId}
          onDone={() => setCreating(false)}
        />
      )}

      {isLoading && (
        <div className="text-sm text-muted-foreground">{t("common.loading")}</div>
      )}

      {webhooks && webhooks.length === 0 && !creating && (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <WebhookIcon className="mx-auto h-8 w-8 text-muted-foreground/40" />
          <p className="mt-2 text-sm text-muted-foreground">
            {t("webhooks.noWebhooks")}
          </p>
        </div>
      )}

      <div className="space-y-3">
        {(webhooks ?? []).map((hook) => (
          <WebhookCard
            key={hook.id}
            webhook={hook}
            expanded={expandedId === hook.id}
            onToggle={() => setExpandedId(expandedId === hook.id ? null : hook.id)}
          />
        ))}
      </div>
    </div>
  );
}

// ── Create / Edit form ──────────────────────────────────────────────

function WebhookForm({
  companyId,
  webhook,
  onDone,
}: {
  companyId: string;
  webhook?: Webhook;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [url, setUrl] = useState(webhook?.url ?? "");
  const [secret, setSecret] = useState("");
  const [description, setDescription] = useState(webhook?.description ?? "");
  const [filters, setFilters] = useState<string[]>(webhook?.eventFilters ?? ["*"]);
  const [active, setActive] = useState(webhook?.active ?? true);

  const mutation = useMutation({
    mutationFn: () => {
      const data = {
        url,
        secret: secret || null,
        eventFilters: filters,
        description: description || null,
        active,
      };
      return webhook
        ? webhooksApi.update(webhook.id, data)
        : webhooksApi.create(companyId, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.webhooks.list(companyId) });
      onDone();
    },
  });

  function toggleFilter(value: string) {
    if (value === "*") {
      setFilters(["*"]);
      return;
    }
    const next = filters.includes(value)
      ? filters.filter((f) => f !== value)
      : [...filters.filter((f) => f !== "*"), value];
    setFilters(next.length === 0 ? ["*"] : next);
  }

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-4">
      <div>
        <label className="text-xs font-medium text-muted-foreground">{t("webhooks.url")}</label>
        <input
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
          placeholder="https://example.com/webhook"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground">
          {t("webhooks.secret")}
        </label>
        <input
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono outline-none focus:ring-1 focus:ring-ring"
          placeholder={webhook ? t("webhooks.leaveEmptyToKeep") : t("webhooks.optionalSecret")}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          type="password"
        />
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground">{t("webhooks.descriptionLabel")}</label>
        <input
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
          placeholder={t("webhooks.optionalDescription")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground">{t("webhooks.events")}</label>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {COMMON_EVENT_KEYS.map((evt) => (
            <button
              key={evt.value}
              type="button"
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                filters.includes(evt.value)
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border text-muted-foreground hover:bg-accent/50",
              )}
              onClick={() => toggleFilter(evt.value)}
            >
              {filters.includes(evt.value) && <Check className="mr-1 h-3 w-3" />}
              {t(evt.labelKey)}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
            className="rounded"
          />
          {t("webhooks.active")}
        </label>
      </div>

      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => mutation.mutate()}
          disabled={!url || mutation.isPending}
        >
          {webhook ? t("common.save") : t("common.create")}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        {mutation.isError && (
          <span className="text-xs text-destructive self-center">
            {(mutation.error as Error).message}
          </span>
        )}
      </div>
    </div>
  );
}

// ── Webhook card ────────────────────────────────────────────────────

function WebhookCard({
  webhook,
  expanded,
  onToggle,
}: {
  webhook: Webhook;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const companyId = webhook.companyId;
  const [editing, setEditing] = useState(false);

  const toggleActive = useMutation({
    mutationFn: () => webhooksApi.update(webhook.id, { active: !webhook.active }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.webhooks.list(companyId) });
    },
  });

  const remove = useMutation({
    mutationFn: () => webhooksApi.remove(webhook.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.webhooks.list(companyId) });
    },
  });

  const test = useMutation({
    mutationFn: () => webhooksApi.test(webhook.id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.webhooks.deliveries(webhook.id),
      });
    },
  });

  if (editing) {
    return (
      <WebhookForm
        companyId={companyId}
        webhook={webhook}
        onDone={() => setEditing(false)}
      />
    );
  }

  return (
    <div className="rounded-lg border border-border bg-card">
      <div
        className="flex items-center gap-3 px-4 py-3 cursor-pointer hover:bg-accent/30 transition-colors"
        onClick={onToggle}
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
        )}
        <div
          className={cn(
            "h-2 w-2 rounded-full shrink-0",
            webhook.active ? "bg-emerald-500" : "bg-muted-foreground/40",
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium truncate">{webhook.url}</div>
          {webhook.description && (
            <div className="text-xs text-muted-foreground truncate">
              {webhook.description}
            </div>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {webhook.eventFilters.slice(0, 3).map((f) => (
            <span
              key={f}
              className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[10px] text-muted-foreground"
            >
              {f}
            </span>
          ))}
          {webhook.eventFilters.length > 3 && (
            <span className="text-[10px] text-muted-foreground">
              +{webhook.eventFilters.length - 3}
            </span>
          )}
        </div>
      </div>

      {expanded && (
        <div className="border-t border-border px-4 py-3 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                setEditing(true);
              }}
            >
              {t("common.edit")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                toggleActive.mutate();
              }}
            >
              {webhook.active ? (
                <>
                  <EyeOff className="mr-1.5 h-3 w-3" /> {t("webhooks.disable")}
                </>
              ) : (
                <>
                  <Eye className="mr-1.5 h-3 w-3" /> {t("webhooks.enable")}
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                test.mutate();
              }}
              disabled={test.isPending}
            >
              <Play className="mr-1.5 h-3 w-3" />
              {t("webhooks.test")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(t("webhooks.confirmDelete"))) remove.mutate();
              }}
            >
              <Trash2 className="mr-1.5 h-3 w-3" />
              {t("common.delete")}
            </Button>
          </div>

          <div className="text-xs text-muted-foreground">
            {t("webhooks.created", { time: timeAgo(webhook.createdAt) })}
            {webhook.secret && webhook.secret !== "null" && ` · ${t("webhooks.signedWithHmac")}`}
          </div>

          <DeliveryHistory webhookId={webhook.id} />
        </div>
      )}
    </div>
  );
}

// ── Delivery history ────────────────────────────────────────────────

function DeliveryHistory({ webhookId }: { webhookId: string }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { data: deliveries, isLoading } = useQuery({
    queryKey: queryKeys.webhooks.deliveries(webhookId),
    queryFn: () => webhooksApi.listDeliveries(webhookId, 20),
  });

  const retry = useMutation({
    mutationFn: (id: string) => webhooksApi.retryDelivery(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.webhooks.deliveries(webhookId),
      });
    },
  });

  if (isLoading) {
    return <div className="text-xs text-muted-foreground">{t("webhooks.loadingDeliveries")}</div>;
  }

  if (!deliveries || deliveries.length === 0) {
    return (
      <div className="text-xs text-muted-foreground">{t("webhooks.noDeliveries")}</div>
    );
  }

  return (
    <div>
      <div className="text-xs font-medium text-muted-foreground mb-1.5">
        {t("webhooks.recentDeliveries")}
      </div>
      <div className="space-y-1">
        {deliveries.map((d) => (
          <div
            key={d.id}
            className="flex items-center gap-2 rounded px-2 py-1 text-xs hover:bg-accent/30"
          >
            <StatusDot status={d.status} />
            <span className="font-mono text-[10px] text-muted-foreground w-20 shrink-0">
              {d.eventAction}
            </span>
            <span className="flex-1 truncate text-muted-foreground">
              {d.responseStatus ? `HTTP ${d.responseStatus}` : d.error ?? t("webhooks.pending")}
            </span>
            <span className="text-muted-foreground/60 shrink-0">
              {timeAgo(d.createdAt)}
            </span>
            {(d.status === "failed" || d.status === "pending") && (
              <button
                type="button"
                className="p-0.5 text-muted-foreground hover:text-foreground"
                onClick={() => retry.mutate(d.id)}
                title={t("webhooks.retry")}
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function StatusDot({ status }: { status: string }) {
  return (
    <div
      className={cn(
        "h-1.5 w-1.5 rounded-full shrink-0",
        status === "success" && "bg-emerald-500",
        status === "failed" && "bg-red-500",
        status === "pending" && "bg-amber-500",
        status === "skipped" && "bg-muted-foreground/40",
      )}
    />
  );
}

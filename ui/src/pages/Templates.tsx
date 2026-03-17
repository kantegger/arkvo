import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CompanyTemplate, CompanyTemplateSummary, CompanyTemplateBlueprint } from "@arkvo/shared";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { useCompany } from "../context/CompanyContext";
import { templatesApi } from "../api/templates";
import { queryKeys } from "../lib/queryKeys";
import { Button } from "@/components/ui/button";
import { cn } from "../lib/utils";
import {
  LayoutTemplate,
  Plus,
  Upload,
  Trash2,
  ChevronDown,
  ChevronRight,
  Rocket,
  Users,
  Sparkles,
  FolderKanban,
  Shield,
  Building2,
  RefreshCw,
  Layers,
  AlertTriangle,
  X,
  Crown,
  Key,
} from "lucide-react";

export function Templates() {
  const { t } = useTranslation();
  const { setBreadcrumbs } = useBreadcrumbs();
  const queryClient = useQueryClient();

  useEffect(() => {
    setBreadcrumbs([{ label: t("templates.title") }]);
    return () => setBreadcrumbs([]);
  }, [setBreadcrumbs, t]);

  const { data: templates, isLoading } = useQuery({
    queryKey: queryKeys.templates.listAll,
    queryFn: () => templatesApi.listAll(),
  });

  const [creating, setCreating] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [bootstrapId, setBootstrapId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);

  const builtInTemplates = useMemo(
    () => (templates ?? []).filter((t) => t.builtIn),
    [templates],
  );
  const customTemplates = useMemo(
    () => (templates ?? []).filter((t) => !t.builtIn),
    [templates],
  );

  const categories = useMemo(() => {
    const cats = new Set<string>();
    builtInTemplates.forEach((t) => {
      if (t.category) cats.add(t.category);
    });
    return Array.from(cats).sort();
  }, [builtInTemplates]);

  const filteredBuiltIn = useMemo(
    () =>
      categoryFilter
        ? builtInTemplates.filter((t) => t.category === categoryFilter)
        : builtInTemplates,
    [builtInTemplates, categoryFilter],
  );

  const importMutation = useMutation({
    mutationFn: (data: Record<string, unknown> | Record<string, unknown>[]) =>
      templatesApi.import(data),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.templates.listAll });
      alert(`Imported ${result.imported} template(s):\n${result.results.map((r) => `  ${r.slug} (${r.action})`).join("\n")}`);
    },
  });

  function handleImportFile() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const data = JSON.parse(text);
        importMutation.mutate(data);
      } catch {
        alert("Invalid JSON file");
      }
    };
    input.click();
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">{t("templates.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("templates.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={handleImportFile} disabled={importMutation.isPending}>
            <Upload className="mr-1.5 h-3.5 w-3.5" />
            {importMutation.isPending ? t("common.importing") : t("templates.importJson")}
          </Button>
          <Button size="sm" onClick={() => setCreating(true)} disabled={creating}>
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {t("templates.newTemplate")}
          </Button>
        </div>
      </div>

      {creating && <TemplateForm onDone={() => setCreating(false)} />}

      {isLoading && (
        <div className="text-sm text-muted-foreground">{t("common.loading")}</div>
      )}

      {/* ── Starter Kits (built-in gallery) ────────────────────────── */}
      {builtInTemplates.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-sm font-semibold">{t("templates.starterKits")}</h2>
            <p className="text-xs text-muted-foreground">
              {t("templates.starterKitsDesc")}
            </p>
          </div>

          {/* Category filter pills */}
          {categories.length > 1 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                  categoryFilter === null
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:text-foreground",
                )}
                onClick={() => setCategoryFilter(null)}
              >
                {t("templates.allCategories")}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-medium transition-colors capitalize",
                    categoryFilter === cat
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground",
                  )}
                  onClick={() => setCategoryFilter(categoryFilter === cat ? null : cat)}
                >
                  {t(`categories.${cat}`, { defaultValue: cat })}
                </button>
              ))}
            </div>
          )}

          {/* Gallery grid */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredBuiltIn.map((tpl) => (
              <StarterKitCard
                key={tpl.id}
                template={tpl}
                onPreview={() => setPreviewId(tpl.id)}
                onBootstrap={() => setBootstrapId(tpl.id)}
              />
            ))}
          </div>
        </section>
      )}

      {/* ── Custom templates (list view) ───────────────────────────── */}
      {(customTemplates.length > 0 || (!isLoading && templates && templates.length === 0 && !creating)) && (
        <section className="space-y-3">
          {builtInTemplates.length > 0 && customTemplates.length > 0 && (
            <h2 className="text-sm font-semibold">{t("templates.customTemplates")}</h2>
          )}

          {templates && templates.length === 0 && !creating && (
            <div className="rounded-lg border border-dashed border-border p-8 text-center">
              <LayoutTemplate className="mx-auto h-8 w-8 text-muted-foreground/40" />
              <p className="mt-2 text-sm text-muted-foreground">
                {t("templates.noTemplates")}
              </p>
            </div>
          )}

          {customTemplates.map((tpl) => (
            <TemplateCard
              key={tpl.id}
              template={tpl}
              expanded={expandedId === tpl.id}
              onToggle={() => setExpandedId(expandedId === tpl.id ? null : tpl.id)}
              onBootstrap={() => setBootstrapId(tpl.id)}
            />
          ))}
        </section>
      )}

      {previewId && (
        <TemplateDetailDialog
          templateId={previewId}
          onClose={() => setPreviewId(null)}
          onBootstrap={() => {
            setPreviewId(null);
            setBootstrapId(previewId);
          }}
        />
      )}

      {bootstrapId && (
        <BootstrapDialog
          templateId={bootstrapId}
          onClose={() => setBootstrapId(null)}
        />
      )}
    </div>
  );
}

// ── Starter kit gallery card ──────────────────────────────────────

function StarterKitCard({
  template,
  onPreview,
  onBootstrap,
}: {
  template: CompanyTemplateSummary;
  onPreview: () => void;
  onBootstrap: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div
      className="group rounded-lg border border-border bg-card p-4 space-y-3 hover:border-primary/40 hover:shadow-sm transition-all cursor-pointer"
      onClick={onPreview}
    >
      <div className="flex items-start justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold">
              {t(`templateData.${template.slug}.name`, { defaultValue: template.name })}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
              <Shield className="h-2.5 w-2.5" />
              {t("templates.builtIn")}
            </span>
          </div>
          {template.category && (
            <span className="text-[10px] text-muted-foreground">
              {t(`categories.${template.category}`, { defaultValue: template.category })}
            </span>
          )}
        </div>
      </div>

      {template.description && (
        <p className="text-xs text-muted-foreground line-clamp-2">
          {t(`templateData.${template.slug}.description`, { defaultValue: template.description })}
        </p>
      )}

      <div className="flex items-center gap-3 text-[10px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <Users className="h-3 w-3" />
          {t("templates.agents", { count: template.agentCount })}
        </span>
        <span className="flex items-center gap-1">
          <Sparkles className="h-3 w-3" />
          {t("templates.skills", { count: template.skillCount })}
        </span>
        <span className="flex items-center gap-1">
          <FolderKanban className="h-3 w-3" />
          {t("templates.projects", { count: template.projectCount })}
        </span>
      </div>

      <Button
        size="sm"
        className="w-full"
        onClick={(e) => {
          e.stopPropagation();
          onBootstrap();
        }}
      >
        <Rocket className="mr-1.5 h-3 w-3" />
        {t("templates.useTemplate")}
      </Button>
    </div>
  );
}

// ── Template form ──────────────────────────────────────────────────

function TemplateForm({
  template,
  onDone,
}: {
  template?: CompanyTemplate;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [name, setName] = useState(template?.name ?? "");
  const [slug, setSlug] = useState(template?.slug ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [category, setCategory] = useState(template?.category ?? "");
  const [icon, setIcon] = useState(template?.icon ?? "");
  const [blueprintJson, setBlueprintJson] = useState(
    template ? JSON.stringify(template.blueprint, null, 2) : DEFAULT_BLUEPRINT,
  );
  const [enabled, setEnabled] = useState(template?.enabled ?? true);
  const [autoSlug, setAutoSlug] = useState(!template);

  function deriveSlug(name: string) {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 64);
  }

  function handleNameChange(value: string) {
    setName(value);
    if (autoSlug) setSlug(deriveSlug(value));
  }

  const mutation = useMutation({
    mutationFn: () => {
      let blueprint: Record<string, unknown>;
      try {
        blueprint = JSON.parse(blueprintJson);
      } catch {
        throw new Error("Invalid JSON in blueprint");
      }
      const data = {
        name,
        slug,
        description: description || null,
        category: category || null,
        icon: icon || null,
        blueprint,
        enabled,
      };
      return template
        ? templatesApi.update(template.id, data)
        : templatesApi.create(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.templates.listAll });
      onDone();
    },
  });

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium text-muted-foreground">{t("templates.form.name")}</label>
          <input
            className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
            placeholder={t("templates.form.namePlaceholder")}
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground">{t("templates.form.slug")}</label>
          <input
            className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono outline-none focus:ring-1 focus:ring-ring"
            placeholder={t("templates.form.slugPlaceholder")}
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setAutoSlug(false);
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium text-muted-foreground">{t("templates.form.category")}</label>
          <input
            className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
            placeholder={t("templates.form.categoryPlaceholder")}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground">{t("templates.form.icon")}</label>
          <input
            className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
            placeholder={t("templates.form.iconPlaceholder")}
            value={icon}
            onChange={(e) => setIcon(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground">{t("templates.form.description")}</label>
        <input
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
          placeholder={t("templates.form.descriptionPlaceholder")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground">
          {t("templates.form.blueprintJson")}
        </label>
        <textarea
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono outline-none focus:ring-1 focus:ring-ring min-h-[300px] resize-y"
          placeholder={t("templates.form.blueprintPlaceholder")}
          value={blueprintJson}
          onChange={(e) => setBlueprintJson(e.target.value)}
        />
      </div>

      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="rounded"
          />
          {t("templates.form.enabled")}
        </label>
      </div>

      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => mutation.mutate()}
          disabled={!name || !slug || mutation.isPending}
        >
          {template ? t("common.save") : t("common.create")}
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

// ── Template card (for custom templates) ──────────────────────────

function TemplateCard({
  template,
  expanded,
  onToggle,
  onBootstrap,
}: {
  template: CompanyTemplateSummary;
  expanded: boolean;
  onToggle: () => void;
  onBootstrap: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);

  const { data: detail } = useQuery({
    queryKey: queryKeys.templates.detail(template.id),
    queryFn: () => templatesApi.get(template.id),
    enabled: expanded || editing,
  });

  const remove = useMutation({
    mutationFn: () => templatesApi.remove(template.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.templates.listAll });
    },
  });

  if (editing && detail) {
    return <TemplateForm template={detail} onDone={() => setEditing(false)} />;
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
        <LayoutTemplate className="h-4 w-4 text-muted-foreground shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{template.name}</span>
            <span className="font-mono text-[10px] text-muted-foreground bg-muted/50 rounded px-1.5 py-0.5">
              {template.slug}
            </span>
            {template.category && (
              <span className="text-[10px] text-muted-foreground bg-muted/50 rounded px-1.5 py-0.5">
                {t(`categories.${template.category}`, { defaultValue: template.category })}
              </span>
            )}
          </div>
          {template.description && (
            <div className="text-xs text-muted-foreground truncate mt-0.5">
              {template.description}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 text-[10px] text-muted-foreground shrink-0">
          <span className="flex items-center gap-1">
            <Users className="h-3 w-3" />
            {template.agentCount}
          </span>
          <span className="flex items-center gap-1">
            <Sparkles className="h-3 w-3" />
            {template.skillCount}
          </span>
          <span className="flex items-center gap-1">
            <FolderKanban className="h-3 w-3" />
            {template.projectCount}
          </span>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-border px-4 py-3 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                onBootstrap();
              }}
            >
              <Rocket className="mr-1.5 h-3 w-3" />
              {t("templates.bootstrapCompany")}
            </Button>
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
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(t("templates.deleteConfirm"))) remove.mutate();
              }}
            >
              <Trash2 className="mr-1.5 h-3 w-3" />
              {t("common.delete")}
            </Button>
          </div>

          {detail && (
            <div className="rounded-md border border-border bg-muted/30 p-3 max-h-64 overflow-y-auto">
              <pre className="text-xs whitespace-pre-wrap font-mono">
                {JSON.stringify(detail.blueprint, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Template detail dialog ─────────────────────────────────────────

const ROLE_ICONS: Record<string, typeof Crown> = {
  head: Crown,
  worker: Users,
};

function TemplateDetailDialog({
  templateId,
  onClose,
  onBootstrap,
}: {
  templateId: string;
  onClose: () => void;
  onBootstrap: () => void;
}) {
  const { t } = useTranslation();

  const { data: detail, isLoading } = useQuery({
    queryKey: queryKeys.templates.detail(templateId),
    queryFn: () => templatesApi.get(templateId),
  });

  const bp = detail?.blueprint;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[85vh] rounded-lg border border-border bg-card shadow-lg flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between p-6 pb-4 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">
                {detail
                  ? t(`templateData.${detail.slug}.name`, { defaultValue: detail.name })
                  : t("common.loading")}
              </h2>
              {detail?.builtIn && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                  <Shield className="h-2.5 w-2.5" />
                  {t("templates.builtIn")}
                </span>
              )}
            </div>
            {detail?.description && (
              <p className="mt-1 text-sm text-muted-foreground">
                {t(`templateData.${detail.slug}.description`, { defaultValue: detail.description })}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors shrink-0 ml-4"
            aria-label={t("common.close")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-2 space-y-5">
          {isLoading && (
            <div className="py-8 text-center text-sm text-muted-foreground">{t("common.loading")}</div>
          )}

          {bp && (
            <>
              {/* Agents */}
              {bp.agents.length > 0 && (
                <section>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                    <Users className="h-3.5 w-3.5" />
                    {t("templates.detail.agents", { count: bp.agents.length })}
                  </h3>
                  <div className="space-y-2">
                    {bp.agents.map((agent) => {
                      const RoleIcon = ROLE_ICONS[agent.role] ?? Users;
                      return (
                        <div key={agent.refKey} className="rounded-md border border-border bg-muted/30 px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <RoleIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                            <span className="text-sm font-medium">{agent.name}</span>
                            <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              {agent.role}
                            </span>
                            {agent.reportsToRef && (
                              <span className="text-[10px] text-muted-foreground">
                                → {bp.agents.find((a) => a.refKey === agent.reportsToRef)?.name ?? agent.reportsToRef}
                              </span>
                            )}
                          </div>
                          {agent.capabilities && (
                            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                              {agent.capabilities}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Skills */}
              {bp.skills.length > 0 && (
                <section>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                    <Sparkles className="h-3.5 w-3.5" />
                    {t("templates.detail.skills", { count: bp.skills.length })}
                  </h3>
                  <div className="space-y-1.5">
                    {bp.skills.map((skill) => (
                      <div key={skill.slug} className="rounded-md border border-border bg-muted/30 px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{skill.name}</span>
                          {skill.assignToAgents && skill.assignToAgents.length > 0 && (
                            <span className="text-[10px] text-muted-foreground">
                              → {skill.assignToAgents.map((ref) => bp.agents.find((a) => a.refKey === ref)?.name ?? ref).join(", ")}
                            </span>
                          )}
                        </div>
                        {skill.description && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{skill.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Projects */}
              {bp.projects.length > 0 && (
                <section>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                    <FolderKanban className="h-3.5 w-3.5" />
                    {t("templates.detail.projects", { count: bp.projects.length })}
                  </h3>
                  <div className="space-y-1.5">
                    {bp.projects.map((proj) => (
                      <div key={proj.name} className="rounded-md border border-border bg-muted/30 px-3 py-2">
                        <div className="flex items-center gap-2">
                          {proj.color && (
                            <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: proj.color }} />
                          )}
                          <span className="text-sm font-medium">{proj.name}</span>
                          {proj.leadAgentRef && (
                            <span className="text-[10px] text-muted-foreground">
                              {t("templates.detail.lead")}: {bp.agents.find((a) => a.refKey === proj.leadAgentRef)?.name ?? proj.leadAgentRef}
                            </span>
                          )}
                        </div>
                        {proj.description && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{proj.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Required secrets */}
              {bp.requiredSecrets.length > 0 && (
                <section>
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                    <Key className="h-3.5 w-3.5" />
                    {t("templates.detail.requiredSecrets", { count: bp.requiredSecrets.length })}
                  </h3>
                  <div className="space-y-1.5">
                    {bp.requiredSecrets.map((sec) => (
                      <div key={sec.key} className="rounded-md border border-border bg-muted/30 px-3 py-2">
                        <span className="text-sm font-medium font-mono">{sec.key}</span>
                        {sec.description && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{sec.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 p-6 pt-4 border-t border-border shrink-0">
          <Button size="sm" onClick={onBootstrap}>
            <Rocket className="mr-1.5 h-3 w-3" />
            {t("templates.useTemplate")}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Bootstrap dialog ───────────────────────────────────────────────

type InstantiateMode = "create" | "overwrite" | "merge";

function BootstrapDialog({
  templateId,
  onClose,
}: {
  templateId: string;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { selectedCompany, setSelectedCompanyId } = useCompany();

  const hasCurrentCompany = !!selectedCompany;
  const [mode, setMode] = useState<InstantiateMode>(hasCurrentCompany ? "merge" : "create");
  const [companyName, setCompanyName] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const bootstrap = useMutation({
    mutationFn: () => {
      const locale = i18n.language !== "en" ? i18n.language : undefined;
      if (mode === "create") {
        return templatesApi.instantiate(templateId, { mode, companyName, locale });
      }
      return templatesApi.instantiate(templateId, {
        mode,
        companyId: selectedCompany!.id,
        locale,
      });
    },
    onSuccess: (result) => {
      // Invalidate all data that the template may have replaced
      queryClient.invalidateQueries({ queryKey: queryKeys.companies.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.agents.list(result.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.projects.list(result.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.skills.list(result.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.goals.list(result.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.tasks.list(result.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.sidebarBadges(result.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(result.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.activity(result.companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.org(result.companyId) });
      // Switch to the target company
      setSelectedCompanyId(result.companyId);

      const headline =
        mode === "create"
          ? t("templates.bootstrap.resultCreate", { name: result.companyName })
          : mode === "overwrite"
            ? t("templates.bootstrap.resultOverwrite", { name: result.companyName })
            : t("templates.bootstrap.resultMerge", { name: result.companyName });

      alert(
        `${headline}\n\n${t("templates.bootstrap.resultSummary", {
          agents: result.agentsCreated,
          skills: result.skillsCreated,
          projects: result.projectsCreated,
          assignments: result.skillAssignments,
        })}\n\n⚠️ ${t("templates.bootstrap.resultWarning")}`,
      );
      onClose();
    },
  });

  const canSubmit =
    mode === "create"
      ? !!companyName.trim()
      : hasCurrentCompany && (mode === "merge" || confirmed);

  const modeOptions: {
    id: InstantiateMode;
    icon: typeof Building2;
    labelKey: string;
    descKey: string;
    disabled?: boolean;
  }[] = [
    {
      id: "merge",
      icon: Layers,
      labelKey: "templates.bootstrap.modeMerge",
      descKey: "templates.bootstrap.modeMergeDesc",
      disabled: !hasCurrentCompany,
    },
    {
      id: "overwrite",
      icon: RefreshCw,
      labelKey: "templates.bootstrap.modeOverwrite",
      descKey: "templates.bootstrap.modeOverwriteDesc",
      disabled: !hasCurrentCompany,
    },
    {
      id: "create",
      icon: Building2,
      labelKey: "templates.bootstrap.modeCreate",
      descKey: "templates.bootstrap.modeCreateDesc",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="w-full max-w-lg rounded-lg border border-border bg-card p-6 space-y-4 shadow-lg">
        <h2 className="text-lg font-semibold">{t("templates.bootstrap.title")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("templates.bootstrap.subtitle")}
        </p>

        {/* Mode selection cards */}
        <div className="space-y-2">
          {modeOptions.map((opt) => {
            const Icon = opt.icon;
            const selected = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={opt.disabled}
                className={cn(
                  "flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-all",
                  selected
                    ? "border-primary bg-primary/5"
                    : "border-border hover:border-primary/30 hover:bg-accent/30",
                  opt.disabled && "opacity-40 cursor-not-allowed hover:border-border hover:bg-transparent",
                )}
                onClick={() => {
                  setMode(opt.id);
                  setConfirmed(false);
                }}
              >
                <div
                  className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
                    selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{t(opt.labelKey)}</div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {t(opt.descKey, { company: selectedCompany?.name ?? "" })}
                  </div>
                </div>
                <div
                  className={cn(
                    "mt-1 h-4 w-4 shrink-0 rounded-full border-2 transition-colors",
                    selected ? "border-primary bg-primary" : "border-muted-foreground/30",
                  )}
                >
                  {selected && (
                    <div className="h-full w-full flex items-center justify-center">
                      <div className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Company name input (create mode only) */}
        {mode === "create" && (
          <div>
            <label className="text-xs font-medium text-muted-foreground">
              {t("templates.bootstrap.companyName")}
            </label>
            <input
              className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring"
              placeholder={t("templates.bootstrap.companyNamePlaceholder")}
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              autoFocus
            />
          </div>
        )}

        {/* Overwrite warning + confirmation */}
        {mode === "overwrite" && hasCurrentCompany && (
          <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 space-y-2">
            <div className="flex items-start gap-2 text-xs text-destructive">
              <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              <span>{t("templates.bootstrap.overwriteWarning", { company: selectedCompany!.name })}</span>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="rounded"
              />
              <span className="text-muted-foreground">{t("common.delete")} &amp; {t("templates.bootstrap.apply")}</span>
            </label>
          </div>
        )}

        {/* No company warning for overwrite/merge without selection */}
        {mode !== "create" && !hasCurrentCompany && (
          <p className="text-xs text-muted-foreground">
            {t("templates.bootstrap.noCompanySelected")}
          </p>
        )}

        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={() => bootstrap.mutate()}
            disabled={!canSubmit || bootstrap.isPending}
          >
            <Rocket className="mr-1.5 h-3 w-3" />
            {bootstrap.isPending ? t("templates.bootstrap.applying") : t("templates.bootstrap.apply")}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>

        {bootstrap.isError && (
          <div className="text-xs text-destructive">
            {(bootstrap.error as Error).message}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Default blueprint JSON ─────────────────────────────────────────

const DEFAULT_BLUEPRINT = JSON.stringify(
  {
    company: {
      description: "",
      requireBoardApprovalForNewAgents: false,
    },
    agents: [
      {
        refKey: "lead",
        name: "Lead Agent",
        role: "head",
        adapterType: "claude_local",
        capabilities: "Coordinates the team and manages workflows.",
      },
    ],
    skills: [],
    projects: [],
    requiredSecrets: [],
  },
  null,
  2,
);

import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "@/lib/router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Skill, SkillWithAgents, CatalogSkill } from "@arkvo/shared";
import { useCompany } from "../context/CompanyContext";
import { useBreadcrumbs } from "../context/BreadcrumbContext";
import { skillsApi } from "../api/skills";
import { queryKeys } from "../lib/queryKeys";
import { Button } from "@/components/ui/button";
import { cn } from "../lib/utils";
import { timeAgo } from "../lib/timeAgo";
import {
  Sparkles,
  Plus,
  Trash2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  BookOpen,
  Users,
  Check,
} from "lucide-react";

export function Skills() {
  const { t } = useTranslation();
  const { selectedCompany, selectedCompanyId } = useCompany();
  const { setBreadcrumbs } = useBreadcrumbs();
  const companyId = selectedCompanyId ?? "";

  useEffect(() => {
    setBreadcrumbs([{ label: t("skills.title") }]);
    return () => setBreadcrumbs([]);
  }, [setBreadcrumbs, t]);

  const { data: skills, isLoading } = useQuery({
    queryKey: queryKeys.skills.list(companyId),
    queryFn: () => skillsApi.list(companyId),
    enabled: !!companyId,
  });

  const [searchParams, setSearchParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const expandFromUrl = searchParams.get("expand");
  const [expandedId, setExpandedId] = useState<string | null>(expandFromUrl);

  useEffect(() => {
    if (expandFromUrl) {
      setExpandedId(expandFromUrl);
      setSearchParams((prev) => { prev.delete("expand"); return prev; }, { replace: true });
    }
  }, [expandFromUrl, setSearchParams]);

  if (!selectedCompany) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">{t("skills.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("skills.subtitle")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => { setCatalogOpen(true); setCreating(false); }}
          >
            <BookOpen className="mr-1.5 h-3.5 w-3.5" />
            {t("skills.addFromCatalog")}
          </Button>
          <Button
            size="sm"
            onClick={() => { setCreating(true); setCatalogOpen(false); }}
            disabled={creating}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {t("skills.createCustom")}
          </Button>
        </div>
      </div>

      {catalogOpen && (
        <CatalogPicker
          companyId={companyId}
          onClose={() => setCatalogOpen(false)}
        />
      )}

      {creating && (
        <SkillForm companyId={companyId} onDone={() => setCreating(false)} />
      )}

      {isLoading && (
        <div className="text-sm text-muted-foreground">{t("common.loading")}</div>
      )}

      {skills && skills.length === 0 && !creating && !catalogOpen && (
        <div className="rounded-lg border border-dashed border-border p-8 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-muted-foreground/40" />
          <p className="mt-2 text-sm text-muted-foreground">
            {t("skills.noSkills")}
          </p>
        </div>
      )}

      <div className="space-y-3">
        {(skills ?? []).map((skill) => (
          <SkillCard
            key={skill.id}
            skill={skill}
            expanded={expandedId === skill.id}
            onToggle={() =>
              setExpandedId(expandedId === skill.id ? null : skill.id)
            }
          />
        ))}
      </div>
    </div>
  );
}

// ── Catalog picker ────────────────────────────────────────────────────

const CATEGORY_LABELS: Record<string, string> = {
  design: "Design",
  engineering: "Engineering",
  marketing: "Marketing",
  product: "Product",
  "project-management": "Project Mgmt",
  "spatial-computing": "Spatial / XR",
  specialized: "Specialized",
  support: "Support",
  testing: "Testing",
  templates: "Templates",
};

function CatalogPicker({
  companyId,
  onClose,
}: {
  companyId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const { data: catalog, isLoading } = useQuery({
    queryKey: queryKeys.skills.catalog(companyId),
    queryFn: () => skillsApi.catalog(companyId),
  });

  // Derive categories from data
  const categories = useMemo(() => {
    if (!catalog) return [];
    const cats = new Map<string, number>();
    for (const s of catalog) {
      cats.set(s.category, (cats.get(s.category) ?? 0) + 1);
    }
    return Array.from(cats.entries()).map(([id, count]) => ({ id, count }));
  }, [catalog]);

  // Filter by category + search
  const filtered = useMemo(() => {
    if (!catalog) return [];
    let list = catalog;
    if (activeCategory) list = list.filter((s) => s.category === activeCategory);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.slug.toLowerCase().includes(q) ||
          (s.description ?? "").toLowerCase().includes(q),
      );
    }
    return list;
  }, [catalog, activeCategory, search]);

  const addMutation = useMutation({
    mutationFn: async () => {
      const toAdd = (catalog ?? []).filter((s) => selected.has(s.slug));
      for (const skill of toAdd) {
        await skillsApi.create(companyId, {
          name: skill.name,
          slug: skill.slug,
          description: skill.description,
          content: skill.content,
          enabled: true,
        });
      }
      return toAdd.length;
    },
    onSuccess: (count) => {
      queryClient.invalidateQueries({ queryKey: queryKeys.skills.list(companyId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.skills.catalog(companyId) });
      alert(t("skills.catalog.added", { count }));
      onClose();
    },
  });

  function toggleSlug(slug: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  function selectAllFiltered() {
    const slugs = filtered.map((s) => s.slug);
    const allSelected = slugs.every((s) => selected.has(s));
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) {
        for (const s of slugs) next.delete(s);
      } else {
        for (const s of slugs) next.add(s);
      }
      return next;
    });
  }

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold">{t("skills.catalog.title")}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t("skills.catalog.subtitle")}
            {catalog && ` (${catalog.length})`}
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      </div>

      {isLoading && (
        <div className="text-sm text-muted-foreground">{t("common.loading")}</div>
      )}

      {catalog && catalog.length === 0 && (
        <div className="rounded-md border border-dashed border-border p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {t("skills.catalog.noCatalogSkills")}
          </p>
        </div>
      )}

      {catalog && catalog.length > 0 && (
        <>
          {/* Search */}
          <input
            className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
            placeholder={t("skills.searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {/* Category tabs */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
                !activeCategory
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground hover:bg-accent",
              )}
              onClick={() => setActiveCategory(null)}
            >
              {t("templates.allCategories")} ({catalog.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors",
                  activeCategory === cat.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground hover:bg-accent",
                )}
                onClick={() => setActiveCategory(activeCategory === cat.id ? null : cat.id)}
              >
                {CATEGORY_LABELS[cat.id] ?? cat.id} ({cat.count})
              </button>
            ))}
          </div>

          {/* Select all filtered / count */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={selectAllFiltered}
            >
              {filtered.length > 0 && filtered.every((s) => selected.has(s.slug))
                ? `${t("common.deselectAll")} (${filtered.length})`
                : `${t("common.selectAll")} (${filtered.length})`}
            </button>
            {selected.size > 0 && (
              <span className="text-xs text-muted-foreground">
                {selected.size} {t("common.selected")}
              </span>
            )}
          </div>

          {/* Skill list */}
          <div className="space-y-1.5 max-h-96 overflow-y-auto">
            {filtered.map((skill) => {
              const isSelected = selected.has(skill.slug);
              return (
                <button
                  key={skill.slug}
                  type="button"
                  className={cn(
                    "flex w-full items-start gap-3 rounded-lg border p-2.5 text-left transition-all",
                    isSelected
                      ? "border-primary bg-primary/5"
                      : "border-border hover:border-primary/30 hover:bg-accent/30",
                  )}
                  onClick={() => toggleSlug(skill.slug)}
                >
                  <div
                    className={cn(
                      "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors",
                      isSelected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-muted-foreground/30",
                    )}
                  >
                    {isSelected && <Check className="h-2.5 w-2.5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium">{skill.name}</span>
                      <span className="rounded bg-muted/60 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {CATEGORY_LABELS[skill.category] ?? skill.category}
                      </span>
                    </div>
                    {skill.description && (
                      <div className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                        {skill.description}
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] text-muted-foreground shrink-0 mt-1">
                    {(skill.content.length / 1000).toFixed(1)}k
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="py-4 text-center text-xs text-muted-foreground">
                {t("common.noMatches")}
              </div>
            )}
          </div>

          {/* Action buttons */}
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() => addMutation.mutate()}
              disabled={selected.size === 0 || addMutation.isPending}
            >
              {addMutation.isPending
                ? t("skills.catalog.adding")
                : t("skills.catalog.addSelected", { count: selected.size })}
            </Button>
            <Button size="sm" variant="ghost" onClick={onClose}>
              {t("common.cancel")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

// ── Skill form ──────────────────────────────────────────────────────

function SkillForm({
  companyId,
  skill,
  onDone,
}: {
  companyId: string;
  skill?: Skill;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [name, setName] = useState(skill?.name ?? "");
  const [slug, setSlug] = useState(skill?.slug ?? "");
  const [description, setDescription] = useState(skill?.description ?? "");
  const [content, setContent] = useState(skill?.content ?? "");
  const [enabled, setEnabled] = useState(skill?.enabled ?? true);
  const [autoSlug, setAutoSlug] = useState(!skill);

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
      const data = {
        name,
        slug,
        description: description || null,
        content,
        enabled,
      };
      return skill
        ? skillsApi.update(skill.id, data)
        : skillsApi.create(companyId, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.skills.list(companyId) });
      onDone();
    },
  });

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs font-medium text-muted-foreground">{t("common.name")}</label>
          <input
            className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
            placeholder={t("skills.namePlaceholder")}
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground">{t("common.slug")}</label>
          <input
            className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm font-mono outline-none focus:ring-1 focus:ring-ring"
            placeholder={t("skills.slugPlaceholder")}
            value={slug}
            onChange={(e) => {
              setSlug(e.target.value);
              setAutoSlug(false);
            }}
          />
        </div>
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground">{t("common.description")}</label>
        <input
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
          placeholder={t("skills.descriptionPlaceholder")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      <div>
        <label className="text-xs font-medium text-muted-foreground">
          {t("skills.contentMarkdown")}
        </label>
        <textarea
          className="mt-1 w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono outline-none focus:ring-1 focus:ring-ring min-h-[200px] resize-y"
          placeholder={t("skills.contentPlaceholder")}
          value={content}
          onChange={(e) => setContent(e.target.value)}
        />
        <div className="mt-1 text-[10px] text-muted-foreground">
          {content.length.toLocaleString()} {t("common.characters")}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="rounded"
          />
          {t("common.enabled")}
        </label>
      </div>

      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => mutation.mutate()}
          disabled={!name || !slug || !content || mutation.isPending}
        >
          {skill ? t("common.save") : t("common.create")}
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

// ── Skill card ──────────────────────────────────────────────────────

function SkillCard({
  skill,
  expanded,
  onToggle,
}: {
  skill: SkillWithAgents;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const companyId = skill.companyId;
  const [editing, setEditing] = useState(false);

  const toggleEnabled = useMutation({
    mutationFn: () => skillsApi.update(skill.id, { enabled: !skill.enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.skills.list(companyId) });
    },
  });

  const remove = useMutation({
    mutationFn: () => skillsApi.remove(skill.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.skills.list(companyId) });
    },
  });

  if (editing) {
    return (
      <SkillForm
        companyId={companyId}
        skill={skill}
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
            skill.enabled ? "bg-emerald-500" : "bg-muted-foreground/40",
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{skill.name}</span>
            <span className="font-mono text-[10px] text-muted-foreground bg-muted/50 rounded px-1.5 py-0.5">
              {skill.slug}
            </span>
          </div>
          {/* Agent badges */}
          {skill.agents.length > 0 ? (
            <div className="flex items-center gap-1 mt-1 flex-wrap">
              <Users className="h-3 w-3 text-muted-foreground shrink-0" />
              {skill.agents.map((agent) => (
                <span
                  key={agent.id}
                  className="inline-flex items-center rounded-full bg-accent/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground"
                >
                  {agent.icon && <span className="mr-0.5">{agent.icon}</span>}
                  {agent.name}
                </span>
              ))}
            </div>
          ) : (
            <div className="text-[10px] text-muted-foreground/50 mt-0.5">
              {t("skills.notAssigned")}
            </div>
          )}
        </div>
        <span className="text-[10px] text-muted-foreground shrink-0">
          {skill.content.length.toLocaleString()} chars
        </span>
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
                toggleEnabled.mutate();
              }}
            >
              {skill.enabled ? (
                <>
                  <EyeOff className="mr-1.5 h-3 w-3" /> {t("common.disable")}
                </>
              ) : (
                <>
                  <Eye className="mr-1.5 h-3 w-3" /> {t("common.enable")}
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-destructive hover:text-destructive"
              onClick={(e) => {
                e.stopPropagation();
                if (confirm(t("skills.deleteConfirm")))
                  remove.mutate();
              }}
            >
              <Trash2 className="mr-1.5 h-3 w-3" />
              {t("common.delete")}
            </Button>
          </div>

          <div className="text-xs text-muted-foreground">
            {t("common.created")} {timeAgo(skill.createdAt)} · {t("common.updated")} {timeAgo(skill.updatedAt)}
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3 max-h-64 overflow-y-auto">
            <pre className="text-xs whitespace-pre-wrap font-mono">
              {skill.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}

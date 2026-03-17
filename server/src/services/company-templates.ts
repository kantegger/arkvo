import { and, eq } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { resolveArkvoInstanceRoot } from "../home-paths.js";
import { logger } from "../middleware/logger.js";
import path from "node:path";
import fs from "node:fs/promises";
import {
  companyTemplates,
  companies,
  agents,
  skills,
  agentSkills,
  projects,
  projectWorkspaces,
  projectGoals,
  heartbeatRunEvents,
  agentTaskSessions,
  heartbeatRuns,
  agentWakeupRequests,
  agentApiKeys,
  agentRuntimeState,
  costEvents,
  approvalComments,
  approvals,
  activityLog,
  goals,
  tasks,
  taskComments,
  taskLabels,
  taskReadStates,
  taskApprovals,
  taskAttachments,
  taskDependencies,
  assets,
  joinRequests,
} from "@arkvo/db";
import { normalizeAgentUrlKey, PROJECT_COLORS, AGENT_ROLES } from "@arkvo/shared";
import type {
  CompanyTemplate,
  CompanyTemplateSummary,
  CompanyTemplateBlueprint,
  TemplateInstantiateResult,
  AgentRole,
} from "@arkvo/shared";
import { deduplicateAgentName } from "./agents.js";

// ── helpers ────────────────────────────────────────────────────────

/** Map legacy/non-standard template roles to valid AGENT_ROLES values. */
const LEGACY_ROLE_MAP: Record<string, AgentRole> = {
  head: "ceo",
  worker: "general",
  specialist: "researcher",
  project_manager: "pm",
  marketer: "cmo",
  tester: "qa",
  support: "general",
};

const VALID_ROLES = new Set<string>(AGENT_ROLES);

function normalizeRole(role: string): AgentRole {
  if (VALID_ROLES.has(role)) return role as AgentRole;
  return LEGACY_ROLE_MAP[role] ?? "general";
}

function deriveTaskPrefixBase(name: string) {
  const normalized = name.toUpperCase().replace(/[^A-Z]/g, "");
  return normalized.slice(0, 3) || "CMP";
}

function toTemplate(row: typeof companyTemplates.$inferSelect): CompanyTemplate {
  return {
    ...row,
    blueprint: row.blueprint as CompanyTemplateBlueprint,
  };
}

function toSummary(row: typeof companyTemplates.$inferSelect): CompanyTemplateSummary {
  const bp = row.blueprint as CompanyTemplateBlueprint;
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    icon: row.icon,
    category: row.category,
    version: row.version,
    builtIn: row.builtIn,
    agentCount: bp.agents?.length ?? 0,
    skillCount: bp.skills?.length ?? 0,
    projectCount: bp.projects?.length ?? 0,
    goalCount: bp.goals?.length ?? 0,
    goals: (bp.goals ?? []).map((g) => ({
      refKey: g.refKey,
      name: g.name,
      description: g.description,
      default: g.default,
      projectRefs: g.projectRefs,
    })),
    projects: (bp.projects ?? []).map((p) => ({
      refKey: p.refKey ?? p.name,
      name: p.name,
      isBase: p.isBase,
    })),
    locales: bp.locales
      ? Object.fromEntries(
          Object.entries(bp.locales).map(([lang, loc]) => [
            lang,
            { goals: loc.goals, projects: loc.projects },
          ]),
        )
      : undefined,
  };
}

/** Topological sort agents by reportsToRef dependency. */
function sortAgentsByDependency(
  agentDefs: CompanyTemplateBlueprint["agents"],
): CompanyTemplateBlueprint["agents"] {
  const byRef = new Map(agentDefs.map((a) => [a.refKey, a]));
  const sorted: CompanyTemplateBlueprint["agents"] = [];
  const visited = new Set<string>();

  function visit(a: CompanyTemplateBlueprint["agents"][number]) {
    if (visited.has(a.refKey)) return;
    visited.add(a.refKey);
    if (a.reportsToRef) {
      const parent = byRef.get(a.reportsToRef);
      if (parent) visit(parent);
    }
    sorted.push(a);
  }

  for (const a of agentDefs) visit(a);
  return sorted;
}

// ── service ────────────────────────────────────────────────────────

export function companyTemplateService(db: Db) {
  return {
    list: async (): Promise<CompanyTemplateSummary[]> => {
      const rows = await db
        .select()
        .from(companyTemplates)
        .where(eq(companyTemplates.enabled, true));
      return rows.map(toSummary);
    },

    listAll: async (): Promise<CompanyTemplateSummary[]> => {
      const rows = await db.select().from(companyTemplates);
      return rows.map(toSummary);
    },

    get: async (id: string): Promise<CompanyTemplate | undefined> => {
      const [row] = await db
        .select()
        .from(companyTemplates)
        .where(eq(companyTemplates.id, id));
      return row ? toTemplate(row) : undefined;
    },

    getBySlug: async (slug: string): Promise<CompanyTemplate | undefined> => {
      const [row] = await db
        .select()
        .from(companyTemplates)
        .where(eq(companyTemplates.slug, slug));
      return row ? toTemplate(row) : undefined;
    },

    create: async (
      data: {
        slug: string;
        name: string;
        description?: string | null;
        icon?: string | null;
        category?: string | null;
        version?: string;
        blueprint: CompanyTemplateBlueprint;
        enabled?: boolean;
      },
      userId?: string,
      builtIn?: boolean,
    ): Promise<CompanyTemplate> => {
      const [created] = await db
        .insert(companyTemplates)
        .values({
          slug: data.slug,
          name: data.name,
          description: data.description ?? null,
          icon: data.icon ?? null,
          category: data.category ?? null,
          version: data.version ?? "1.0.0",
          blueprint: data.blueprint,
          enabled: data.enabled ?? true,
          builtIn: builtIn ?? false,
          createdByUserId: userId ?? null,
        })
        .returning();
      return toTemplate(created);
    },

    update: async (
      id: string,
      data: Partial<{
        slug: string;
        name: string;
        description: string | null;
        icon: string | null;
        category: string | null;
        version: string;
        blueprint: CompanyTemplateBlueprint;
        enabled: boolean;
      }>,
    ): Promise<CompanyTemplate | undefined> => {
      const [updated] = await db
        .update(companyTemplates)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(companyTemplates.id, id))
        .returning();
      return updated ? toTemplate(updated) : undefined;
    },

    remove: async (id: string): Promise<boolean> => {
      const result = await db
        .delete(companyTemplates)
        .where(eq(companyTemplates.id, id));
      return ((result as unknown as { rowCount?: number }).rowCount ?? 0) > 0;
    },

    /**
     * Instantiate a template with one of three modes:
     * - "create"    → create a brand-new company
     * - "overwrite" → wipe agents/skills/projects from existing company, then populate
     * - "merge"     → add template agents/skills/projects to existing company
     */
    instantiate: async (
      templateId: string,
      opts: {
        mode: "create" | "overwrite" | "merge";
        companyName?: string;
        companyId?: string;
        userId?: string;
        locale?: string;
        /** Goal refKeys selected by the user. If omitted, all default goals are used. */
        selectedGoalRefs?: string[];
      },
    ): Promise<TemplateInstantiateResult> => {
      const template = await db
        .select()
        .from(companyTemplates)
        .where(eq(companyTemplates.id, templateId))
        .then((rows) => rows[0]);
      if (!template) throw new Error("Template not found");

      const bp = template.blueprint as CompanyTemplateBlueprint;
      const { mode, userId } = opts;
      const loc = opts.locale ? bp.locales?.[opts.locale] : undefined;

      return db.transaction(async (tx) => {
        let companyId: string;
        let companyName: string;
        let agentsRemoved = 0;
        let skillsRemoved = 0;
        let projectsRemoved = 0;

        if (mode === "create") {
          // ── Create new company ─────────────────────────────
          if (!opts.companyName) throw new Error("companyName is required for create mode");

          const companyData: typeof companies.$inferInsert = {
            name: opts.companyName,
            description: loc?.company?.description ?? bp.company?.description ?? null,
            budgetMonthlyCents: bp.company?.budgetMonthlyCents ?? 0,
            requireBoardApprovalForNewAgents:
              bp.company?.requireBoardApprovalForNewAgents ?? false,
            brandColor: bp.company?.brandColor ?? null,
            taskPrefix: deriveTaskPrefixBase(opts.companyName),
          };

          let company: typeof companies.$inferSelect;
          let prefixSuffix = 0;
          const base = deriveTaskPrefixBase(opts.companyName);
          while (true) {
            const candidate =
              prefixSuffix === 0 ? base : `${base}${"A".repeat(prefixSuffix)}`;
            try {
              const [row] = await tx
                .insert(companies)
                .values({ ...companyData, taskPrefix: candidate })
                .returning();
              company = row;
              break;
            } catch (error: unknown) {
              const code =
                typeof error === "object" &&
                error !== null &&
                "code" in error &&
                (error as { code?: string }).code;
              if (code === "23505" && prefixSuffix < 100) {
                prefixSuffix++;
                continue;
              }
              throw error;
            }
          }

          companyId = company.id;
          companyName = company.name;
        } else {
          // ── Apply to existing company ──────────────────────
          if (!opts.companyId) throw new Error("companyId is required for overwrite/merge mode");

          const [company] = await tx
            .select()
            .from(companies)
            .where(eq(companies.id, opts.companyId));
          if (!company) throw new Error("Company not found");

          companyId = company.id;
          companyName = company.name;

          if (mode === "overwrite") {
            // Update company-level settings from blueprint
            if (bp.company) {
              await tx
                .update(companies)
                .set({
                  description: bp.company.description ?? company.description,
                  budgetMonthlyCents: bp.company.budgetMonthlyCents ?? company.budgetMonthlyCents,
                  requireBoardApprovalForNewAgents:
                    bp.company.requireBoardApprovalForNewAgents ?? company.requireBoardApprovalForNewAgents,
                  brandColor: bp.company.brandColor ?? company.brandColor,
                })
                .where(eq(companies.id, companyId));
            }

            // Delete existing resources in FK dependency order.
            // 1) Task child tables
            await tx.delete(taskDependencies).where(eq(taskDependencies.companyId, companyId));
            await tx.delete(taskAttachments).where(eq(taskAttachments.companyId, companyId));
            await tx.delete(taskApprovals).where(eq(taskApprovals.companyId, companyId));
            await tx.delete(taskLabels).where(eq(taskLabels.companyId, companyId));
            await tx.delete(taskReadStates).where(eq(taskReadStates.companyId, companyId));
            await tx.delete(taskComments).where(eq(taskComments.companyId, companyId));
            // 2) activityLog before heartbeatRuns (activityLog.runId → heartbeatRuns.id)
            await tx.delete(activityLog).where(eq(activityLog.companyId, companyId));
            await tx.delete(heartbeatRunEvents).where(eq(heartbeatRunEvents.companyId, companyId));
            await tx.delete(agentTaskSessions).where(eq(agentTaskSessions.companyId, companyId));
            await tx.delete(heartbeatRuns).where(eq(heartbeatRuns.companyId, companyId));
            await tx.delete(agentWakeupRequests).where(eq(agentWakeupRequests.companyId, companyId));
            await tx.delete(agentApiKeys).where(eq(agentApiKeys.companyId, companyId));
            await tx.delete(agentRuntimeState).where(eq(agentRuntimeState.companyId, companyId));
            await tx.delete(costEvents).where(eq(costEvents.companyId, companyId));
            await tx.delete(approvalComments).where(eq(approvalComments.companyId, companyId));
            await tx.delete(approvals).where(eq(approvals.companyId, companyId));
            await tx.delete(agentSkills).where(eq(agentSkills.companyId, companyId));
            await tx.delete(tasks).where(eq(tasks.companyId, companyId));

            // 3) Nullify agent references in tables we want to keep across overwrite
            await tx.update(assets).set({ createdByAgentId: null }).where(eq(assets.companyId, companyId));
            await tx.update(joinRequests).set({ createdAgentId: null }).where(eq(joinRequests.companyId, companyId));

            // 4) Projects before goals (projects.goalId → goals.id)
            //    Projects before agents (projects.leadAgentId → agents.id)
            await tx.delete(projectWorkspaces).where(eq(projectWorkspaces.companyId, companyId));
            const removedProjects = await tx
              .delete(projects)
              .where(eq(projects.companyId, companyId))
              .returning();
            projectsRemoved = removedProjects.length;

            await tx.delete(goals).where(eq(goals.companyId, companyId));

            const removedAgents = await tx
              .delete(agents)
              .where(eq(agents.companyId, companyId))
              .returning();
            agentsRemoved = removedAgents.length;

            const removedSkills = await tx
              .delete(skills)
              .where(eq(skills.companyId, companyId))
              .returning();
            skillsRemoved = removedSkills.length;
          }
          // merge mode: no deletions, just add on top
        }

        // ── Populate skills ──────────────────────────────────
        const skillMap = new Map<string, string>(); // slug → id
        let skillsCreated = 0;
        for (const skillDef of bp.skills ?? []) {
          // In merge mode, reuse existing skill if slug already exists
          if (mode === "merge") {
            const [existing] = await tx
              .select({ id: skills.id })
              .from(skills)
              .where(and(eq(skills.companyId, companyId), eq(skills.slug, skillDef.slug)));
            if (existing) {
              skillMap.set(skillDef.slug, existing.id);
              continue;
            }
          }

          const skillLoc = loc?.skills?.[skillDef.slug];
          const [created] = await tx
            .insert(skills)
            .values({
              companyId,
              name: skillLoc?.name ?? skillDef.name,
              slug: skillDef.slug,
              description: skillLoc?.description ?? skillDef.description ?? null,
              content: skillDef.content,
              enabled: skillDef.enabled ?? true,
              createdByUserId: userId ?? null,
            })
            .returning();
          skillMap.set(skillDef.slug, created.id);
          skillsCreated++;
        }

        // ── Populate agents (topo-sorted by reportsTo) ───────
        const sortedAgents = sortAgentsByDependency(bp.agents ?? []);
        const agentRefMap = new Map<string, string>(); // refKey → agentId
        let agentsCreated = 0;

        // For deduplication in merge mode, load existing agents
        const existingAgents: Array<{ id: string; name: string; status: string }> =
          mode === "merge"
            ? await tx
                .select({ id: agents.id, name: agents.name, status: agents.status })
                .from(agents)
                .where(eq(agents.companyId, companyId))
            : [];

        for (const agentDef of sortedAgents) {
          const agentLoc = loc?.agents?.[agentDef.refKey];
          const agentName = agentLoc?.name ?? agentDef.name;
          const uniqueName = deduplicateAgentName(agentName, existingAgents);
          const reportsTo = agentDef.reportsToRef
            ? agentRefMap.get(agentDef.reportsToRef) ?? null
            : null;

          const [created] = await tx
            .insert(agents)
            .values({
              companyId,
              name: uniqueName,
              role: normalizeRole(agentDef.role),
              title: agentDef.title ?? null,
              icon: agentDef.icon ?? null,
              reportsTo,
              capabilities: agentLoc?.capabilities ?? agentDef.capabilities ?? null,
              adapterType: agentDef.adapterType ?? "claude_local",
              adapterConfig: agentDef.adapterConfig ?? {},
              runtimeConfig: agentDef.runtimeConfig ?? {},
              budgetMonthlyCents: agentDef.budgetMonthlyCents ?? 0,
              permissions: agentDef.permissions ?? {},
              metadata: agentDef.metadata ?? null,
              status: "idle",
            })
            .returning();

          agentRefMap.set(agentDef.refKey, created.id);
          existingAgents.push({ id: created.id, name: uniqueName, status: "idle" });
          agentsCreated++;
        }

        // ── Create agent-skill assignments ───────────────────
        let skillAssignments = 0;
        for (const skillDef of bp.skills ?? []) {
          const skillId = skillMap.get(skillDef.slug);
          if (!skillId || !skillDef.assignToAgents) continue;
          for (const agentRef of skillDef.assignToAgents) {
            const agentId = agentRefMap.get(agentRef);
            if (!agentId) continue;
            await tx.insert(agentSkills).values({ agentId, skillId, companyId });
            skillAssignments++;
          }
        }

        // ── Determine which goals are selected ──────────────
        const bpGoals = bp.goals ?? [];
        const selectedGoalRefSet: Set<string> = opts.selectedGoalRefs
          ? new Set(opts.selectedGoalRefs)
          : new Set(bpGoals.filter((g) => g.default !== false).map((g) => g.refKey));
        const activeGoals = bpGoals.filter((g) => selectedGoalRefSet.has(g.refKey));

        // Collect project refKeys needed by selected goals
        const goalProjectRefs = new Set<string>();
        for (const goal of activeGoals) {
          for (const ref of goal.projectRefs ?? []) {
            goalProjectRefs.add(ref);
          }
        }

        // ── Filter projects: base projects always, goal-linked only if selected ──
        const allProjects = bp.projects ?? [];
        const hasGoals = bpGoals.length > 0;
        const projectsToCreate = hasGoals
          ? allProjects.filter((p) => {
              const ref = p.refKey ?? p.name;
              return p.isBase || goalProjectRefs.has(ref);
            })
          : allProjects; // No goals defined → create all projects (backwards compat)

        // ── Create projects (deduplicated) ──────────────────
        let projectsCreated = 0;
        const usedColors = new Set<string>();
        const projectRefMap = new Map<string, string>(); // refKey → created project id
        for (const projDef of projectsToCreate) {
          const projRef = projDef.refKey ?? projDef.name;
          const projLoc = loc?.projects?.[projDef.name];
          const color =
            projDef.color ??
            PROJECT_COLORS.find((c) => !usedColors.has(c)) ??
            PROJECT_COLORS[projectsCreated % PROJECT_COLORS.length];
          usedColors.add(color);

          const leadAgentId = projDef.leadAgentRef
            ? agentRefMap.get(projDef.leadAgentRef) ?? null
            : null;

          const [created] = await tx
            .insert(projects)
            .values({
              companyId,
              name: projLoc?.name ?? projDef.name,
              description: projLoc?.description ?? projDef.description ?? null,
              status: (projDef.status as any) ?? "backlog",
              color,
              leadAgentId,
            })
            .returning();

          projectRefMap.set(projRef, created.id);

          // Always create a primary workspace for every project.
          const ws = projDef.workspace ?? {};
          const defaultCwd = path.resolve(
            resolveArkvoInstanceRoot(),
            "workspaces",
            "projects",
            created.id,
          );
          const cwdToUse = ws.cwd ?? defaultCwd;
          await fs.mkdir(cwdToUse, { recursive: true }).catch((err) => {
            logger.warn({ err, path: cwdToUse }, "Failed to create template workspace directory");
          });
          await tx.insert(projectWorkspaces).values({
            companyId,
            projectId: created.id,
            name: ws.name ?? projLoc?.name ?? projDef.name,
            cwd: cwdToUse,
            repoUrl: ws.repoUrl ?? null,
            repoRef: ws.repoRef ?? null,
            isPrimary: true,
          });

          projectsCreated++;
        }

        // ── Create goals + goal-project links ───────────────
        let goalsCreated = 0;
        for (const goalDef of activeGoals) {
          const goalLoc = loc?.goals?.[goalDef.refKey];
          const [created] = await tx
            .insert(goals)
            .values({
              companyId,
              title: goalLoc?.name ?? goalDef.name,
              description: goalLoc?.description ?? goalDef.description ?? null,
              level: "company",
              status: "active",
              priority: goalDef.priority ?? 0,
              budgetCents: goalDef.budgetCents ?? 0,
            })
            .returning();
          goalsCreated++;

          // Link goal to its projects (deduplicated — projects may be shared across goals)
          for (const projRef of goalDef.projectRefs ?? []) {
            const projectId = projectRefMap.get(projRef);
            if (projectId) {
              await tx
                .insert(projectGoals)
                .values({ projectId, goalId: created.id, companyId })
                .onConflictDoNothing();
            }
          }
        }

        return {
          mode,
          companyId,
          companyName,
          agentsCreated,
          skillsCreated,
          projectsCreated,
          goalsCreated,
          skillAssignments,
          ...(mode === "overwrite" ? { agentsRemoved, skillsRemoved, projectsRemoved } : {}),
        };
      });
    },
  };
}

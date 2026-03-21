import type { Db } from "@arkvo/db";
import { skills, agentSkills, projectSkills, agents, companyTemplates } from "@arkvo/db";
import { eq, and, inArray } from "drizzle-orm";
import type { Skill, SkillSummary, SkillWithAgents, CatalogSkill, CompanyTemplateBlueprint } from "@arkvo/shared";

export function skillService(db: Db) {
  async function list(companyId: string): Promise<Skill[]> {
    return db.select().from(skills).where(eq(skills.companyId, companyId));
  }

  async function get(id: string): Promise<Skill | undefined> {
    const [row] = await db.select().from(skills).where(eq(skills.id, id));
    return row;
  }

  async function getBySlug(companyId: string, slug: string): Promise<Skill | undefined> {
    const [row] = await db
      .select()
      .from(skills)
      .where(and(eq(skills.companyId, companyId), eq(skills.slug, slug)));
    return row;
  }

  async function create(
    companyId: string,
    data: {
      name: string;
      slug: string;
      description?: string | null;
      content: string;
      enabled?: boolean;
    },
    userId?: string,
  ): Promise<Skill> {
    const [created] = await db
      .insert(skills)
      .values({
        companyId,
        name: data.name,
        slug: data.slug,
        description: data.description ?? null,
        content: data.content,
        enabled: data.enabled ?? true,
        createdByUserId: userId ?? null,
      })
      .returning();
    return created;
  }

  async function update(
    id: string,
    data: {
      name?: string;
      slug?: string;
      description?: string | null;
      content?: string;
      enabled?: boolean;
    },
  ): Promise<Skill> {
    const values: Record<string, unknown> = { updatedAt: new Date() };
    if (data.name !== undefined) values.name = data.name;
    if (data.slug !== undefined) values.slug = data.slug;
    if (data.description !== undefined) values.description = data.description;
    if (data.content !== undefined) values.content = data.content;
    if (data.enabled !== undefined) values.enabled = data.enabled;

    const [updated] = await db
      .update(skills)
      .set(values)
      .where(eq(skills.id, id))
      .returning();
    return updated;
  }

  async function remove(id: string): Promise<void> {
    await db.delete(skills).where(eq(skills.id, id));
  }

  // ── Agent skill assignments ──────────────────────────────────────

  async function listAgentSkills(agentId: string): Promise<SkillSummary[]> {
    const rows = await db
      .select({
        id: skills.id,
        name: skills.name,
        slug: skills.slug,
        description: skills.description,
        enabled: skills.enabled,
      })
      .from(agentSkills)
      .innerJoin(skills, eq(agentSkills.skillId, skills.id))
      .where(eq(agentSkills.agentId, agentId));
    return rows;
  }

  async function assignSkill(
    agentId: string,
    skillId: string,
    companyId: string,
  ): Promise<void> {
    await db
      .insert(agentSkills)
      .values({ agentId, skillId, companyId })
      .onConflictDoNothing();
  }

  async function unassignSkill(agentId: string, skillId: string): Promise<void> {
    await db
      .delete(agentSkills)
      .where(and(eq(agentSkills.agentId, agentId), eq(agentSkills.skillId, skillId)));
  }

  /**
   * Load full skill content for an agent at execution time.
   * Merges agent-scoped skills with project-scoped skills (deduped by slug).
   */
  async function loadSkillsForExecution(
    agentId: string,
    projectId?: string | null,
  ): Promise<Array<{ slug: string; name: string; content: string }>> {
    const agentRows = await db
      .select({
        slug: skills.slug,
        name: skills.name,
        content: skills.content,
      })
      .from(agentSkills)
      .innerJoin(skills, eq(agentSkills.skillId, skills.id))
      .where(and(eq(agentSkills.agentId, agentId), eq(skills.enabled, true)));

    if (!projectId) return agentRows;

    const projectRows = await db
      .select({
        slug: skills.slug,
        name: skills.name,
        content: skills.content,
      })
      .from(projectSkills)
      .innerJoin(skills, eq(projectSkills.skillId, skills.id))
      .where(and(eq(projectSkills.projectId, projectId), eq(skills.enabled, true)));

    // Merge: agent skills take precedence, then add project-only skills
    const seen = new Set(agentRows.map((r) => r.slug));
    const merged = [...agentRows];
    for (const row of projectRows) {
      if (!seen.has(row.slug)) {
        seen.add(row.slug);
        merged.push(row);
      }
    }
    return merged;
  }

  /**
   * Batch load skill summaries for multiple agents (for list views).
   */
  async function skillMapForAgents(
    agentIds: string[],
  ): Promise<Map<string, SkillSummary[]>> {
    if (agentIds.length === 0) return new Map();

    const rows = await db
      .select({
        agentId: agentSkills.agentId,
        id: skills.id,
        name: skills.name,
        slug: skills.slug,
        description: skills.description,
        enabled: skills.enabled,
      })
      .from(agentSkills)
      .innerJoin(skills, eq(agentSkills.skillId, skills.id))
      .where(inArray(agentSkills.agentId, agentIds));

    const map = new Map<string, SkillSummary[]>();
    for (const row of rows) {
      const arr = map.get(row.agentId) ?? [];
      arr.push({
        id: row.id,
        name: row.name,
        slug: row.slug,
        description: row.description,
        enabled: row.enabled,
      });
      map.set(row.agentId, arr);
    }
    return map;
  }

  /**
   * List all company skills with their assigned agents.
   */
  async function listWithAgents(companyId: string): Promise<SkillWithAgents[]> {
    const allSkills = await list(companyId);
    if (allSkills.length === 0) return [];

    // Load all agent-skill assignments for this company in one query
    const assignments = await db
      .select({
        skillId: agentSkills.skillId,
        agentId: agents.id,
        agentName: agents.name,
        agentIcon: agents.icon,
      })
      .from(agentSkills)
      .innerJoin(agents, eq(agentSkills.agentId, agents.id))
      .where(eq(agentSkills.companyId, companyId));

    const agentsBySkill = new Map<string, Array<{ id: string; name: string; icon: string | null }>>();
    for (const row of assignments) {
      const arr = agentsBySkill.get(row.skillId) ?? [];
      arr.push({ id: row.agentId, name: row.agentName, icon: row.agentIcon });
      agentsBySkill.set(row.skillId, arr);
    }

    return allSkills.map((skill) => ({
      ...skill,
      agents: agentsBySkill.get(skill.id) ?? [],
    }));
  }

  /**
   * Get skill definitions not yet added to the company.
   * Sources: skill library (agency-agents) + built-in template blueprints.
   */
  async function catalogSkills(companyId: string): Promise<CatalogSkill[]> {
    // Get existing slugs in this company
    const existing = await db
      .select({ slug: skills.slug })
      .from(skills)
      .where(eq(skills.companyId, companyId));
    const existingSlugs = new Set(existing.map((r) => r.slug));

    const catalog: CatalogSkill[] = [];
    const seenSlugs = new Set<string>();

    // 1) Skill library (agency-agents collection)
    const { SKILL_LIBRARY } = await import("../seed/skill-library.js");
    for (const lib of SKILL_LIBRARY) {
      if (existingSlugs.has(lib.slug) || seenSlugs.has(lib.slug)) continue;
      seenSlugs.add(lib.slug);
      catalog.push({
        slug: lib.slug,
        name: lib.name,
        description: lib.description,
        content: lib.content,
        category: lib.category,
      });
    }

    // 2) Built-in template skills (may overlap — dedup by slug)
    const templates = await db
      .select()
      .from(companyTemplates)
      .where(eq(companyTemplates.builtIn, true));

    for (const tmpl of templates) {
      const bp = tmpl.blueprint as CompanyTemplateBlueprint;
      for (const skillDef of bp.skills ?? []) {
        if (existingSlugs.has(skillDef.slug) || seenSlugs.has(skillDef.slug)) continue;
        seenSlugs.add(skillDef.slug);
        catalog.push({
          slug: skillDef.slug,
          name: skillDef.name,
          description: skillDef.description ?? null,
          content: skillDef.content,
          category: "templates",
          sourceTemplateName: tmpl.name,
          sourceTemplateSlug: tmpl.slug,
        });
      }
    }

    return catalog;
  }

  // ── Project skill assignments ──────────────────────────────────────

  async function listProjectSkills(projectId: string): Promise<SkillSummary[]> {
    const rows = await db
      .select({
        id: skills.id,
        name: skills.name,
        slug: skills.slug,
        description: skills.description,
        enabled: skills.enabled,
      })
      .from(projectSkills)
      .innerJoin(skills, eq(projectSkills.skillId, skills.id))
      .where(eq(projectSkills.projectId, projectId));
    return rows;
  }

  async function assignProjectSkill(
    projectId: string,
    skillId: string,
    companyId: string,
  ): Promise<void> {
    await db
      .insert(projectSkills)
      .values({ projectId, skillId, companyId })
      .onConflictDoNothing();
  }

  async function unassignProjectSkill(projectId: string, skillId: string): Promise<void> {
    await db
      .delete(projectSkills)
      .where(and(eq(projectSkills.projectId, projectId), eq(projectSkills.skillId, skillId)));
  }

  return {
    list,
    listWithAgents,
    catalogSkills,
    get,
    getBySlug,
    create,
    update,
    remove,
    listAgentSkills,
    assignSkill,
    unassignSkill,
    loadSkillsForExecution,
    skillMapForAgents,
    listProjectSkills,
    assignProjectSkill,
    unassignProjectSkill,
  };
}

export interface Skill {
  id: string;
  companyId: string;
  name: string;
  slug: string;
  description: string | null;
  content: string;
  enabled: boolean;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AgentSkillAssignment {
  agentId: string;
  skillId: string;
  companyId: string;
  createdAt: Date;
}

export interface SkillSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  enabled: boolean;
}

/** Skill with the list of agents it's assigned to (for company Skills page). */
export interface SkillWithAgents extends Skill {
  agents: Array<{ id: string; name: string; icon: string | null }>;
}

/** A skill definition available in the catalog (not yet added to company). */
export interface CatalogSkill {
  slug: string;
  name: string;
  description: string | null;
  content: string;
  category: string;
  /** For template-sourced skills */
  sourceTemplateName?: string;
  sourceTemplateSlug?: string;
}

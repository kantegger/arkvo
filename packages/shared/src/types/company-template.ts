export interface CompanyTemplateBlueprintAgent {
  refKey: string;
  name: string;
  role: string;
  title?: string;
  icon?: string;
  reportsToRef?: string;
  capabilities?: string;
  adapterType: string;
  adapterConfig?: Record<string, unknown>;
  runtimeConfig?: Record<string, unknown>;
  budgetMonthlyCents?: number;
  permissions?: { canCreateAgents?: boolean };
  metadata?: Record<string, unknown>;
}

export interface CompanyTemplateBlueprintSkill {
  slug: string;
  name: string;
  description?: string;
  content: string;
  enabled?: boolean;
  assignToAgents?: string[];
}

export interface CompanyTemplateBlueprintProject {
  /** Unique key within this blueprint for goal→project references. Falls back to name if omitted. */
  refKey?: string;
  name: string;
  description?: string;
  status?: string;
  color?: string;
  leadAgentRef?: string;
  /** If true, this project is always created regardless of goal selection. */
  isBase?: boolean;
  workspace?: {
    name?: string;
    cwd?: string;
    repoUrl?: string;
    repoRef?: string;
  };
}

export interface CompanyTemplateBlueprintGoal {
  refKey: string;
  name: string;
  description?: string;
  /** Whether this goal is selected by default in the onboarding wizard. */
  default?: boolean;
  /** Priority level (lower = higher priority). */
  priority?: number;
  /** Budget in cents. */
  budgetCents?: number;
  /** References to project refKeys that belong to this goal. */
  projectRefs: string[];
}

export interface CompanyTemplateBlueprintSecretReq {
  key: string;
  description: string;
  agentRef?: string;
  providerHint?: string;
}

/** Per-locale overrides for blueprint user-facing strings. */
export interface CompanyTemplateBlueprintLocale {
  company?: { description?: string };
  /** Keyed by agent refKey */
  agents?: Record<string, { name?: string; capabilities?: string }>;
  /** Keyed by skill slug */
  skills?: Record<string, { name?: string; description?: string }>;
  /** Keyed by project name (English default) */
  projects?: Record<string, { name?: string; description?: string }>;
  /** Keyed by goal refKey */
  goals?: Record<string, { name?: string; description?: string }>;
}

export interface CompanyTemplateBlueprint {
  company?: {
    description?: string;
    budgetMonthlyCents?: number;
    requireBoardApprovalForNewAgents?: boolean;
    brandColor?: string;
  };
  agents: CompanyTemplateBlueprintAgent[];
  skills: CompanyTemplateBlueprintSkill[];
  projects: CompanyTemplateBlueprintProject[];
  /** Optional goals with references to projects. Used for onboarding goal picker. */
  goals?: CompanyTemplateBlueprintGoal[];
  requiredSecrets: CompanyTemplateBlueprintSecretReq[];
  /** Locale-specific overrides for user-facing strings (e.g. "zh-CN"). */
  locales?: Record<string, CompanyTemplateBlueprintLocale>;
}

export interface CompanyTemplate {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  category: string | null;
  version: string;
  blueprint: CompanyTemplateBlueprint;
  builtIn: boolean;
  enabled: boolean;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CompanyTemplateSummary {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  category: string | null;
  version: string;
  builtIn: boolean;
  agentCount: number;
  skillCount: number;
  projectCount: number;
  goalCount: number;
  /** Goals with their metadata for onboarding UI. */
  goals: Array<{
    refKey: string;
    name: string;
    description?: string;
    default?: boolean;
    projectRefs: string[];
  }>;
  /** Project refKeys and names for display alongside goals. */
  projects: Array<{
    refKey: string;
    name: string;
    isBase?: boolean;
  }>;
  /** Locale overrides for goals/projects (keyed by locale, e.g. "zh-CN"). */
  locales?: Record<string, {
    goals?: Record<string, { name?: string; description?: string }>;
    projects?: Record<string, { name?: string; description?: string }>;
  }>;
}

export interface TemplateInstantiateResult {
  mode: "create" | "overwrite" | "merge";
  companyId: string;
  companyName: string;
  agentsCreated: number;
  skillsCreated: number;
  projectsCreated: number;
  goalsCreated: number;
  skillAssignments: number;
  /** Only present for overwrite mode — counts of removed resources */
  agentsRemoved?: number;
  skillsRemoved?: number;
  projectsRemoved?: number;
}

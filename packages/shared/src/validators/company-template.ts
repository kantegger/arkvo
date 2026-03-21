import { z } from "zod";

const blueprintAgentSchema = z.object({
  refKey: z.string().min(1).max(64),
  name: z.string().min(1).max(128),
  role: z.string().min(1),
  title: z.string().max(128).optional(),
  icon: z.string().max(64).optional(),
  reportsToRef: z.string().max(64).optional(),
  capabilities: z.string().max(4000).optional(),
  adapterType: z.string().min(1).default("claude_local"),
  adapterConfig: z.record(z.unknown()).optional(),
  runtimeConfig: z.record(z.unknown()).optional(),
  budgetMonthlyCents: z.number().int().min(0).optional(),
  permissions: z.object({ canCreateAgents: z.boolean().optional() }).optional(),
  metadata: z.record(z.unknown()).optional(),
});

const blueprintSkillSchema = z.object({
  slug: z.string().min(1).max(64).regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/),
  name: z.string().min(1).max(128),
  description: z.string().max(512).optional(),
  content: z.string().min(1).max(100_000),
  enabled: z.boolean().optional().default(true),
  assignToAgents: z.array(z.string().min(1).max(64)).optional(),
});

const blueprintProjectSchema = z.object({
  refKey: z.string().min(1).max(64).optional(),
  name: z.string().min(1).max(128),
  description: z.string().max(2000).optional(),
  status: z.string().optional(),
  color: z.string().max(32).optional(),
  leadAgentRef: z.string().max(64).optional(),
  isBase: z.boolean().optional(),
  workspace: z
    .object({
      name: z.string().max(128).optional(),
      cwd: z.string().max(512).optional(),
      repoUrl: z.string().url().optional(),
      repoRef: z.string().max(128).optional(),
    })
    .optional(),
});

const blueprintGoalSchema = z.object({
  refKey: z.string().min(1).max(64),
  name: z.string().min(1).max(128),
  description: z.string().max(2000).optional(),
  default: z.boolean().optional(),
  priority: z.number().int().min(0).optional(),
  budgetCents: z.number().int().min(0).optional(),
  projectRefs: z.array(z.string().min(1).max(64)).default([]),
});

const blueprintSecretReqSchema = z.object({
  key: z.string().min(1).max(128),
  description: z.string().max(512),
  agentRef: z.string().max(64).optional(),
  providerHint: z.string().max(64).optional(),
});

const blueprintLocaleSchema = z.object({
  company: z.object({ description: z.string().optional() }).optional(),
  agents: z.record(z.object({ name: z.string().optional(), capabilities: z.string().optional() })).optional(),
  skills: z.record(z.object({ name: z.string().optional(), description: z.string().optional() })).optional(),
  projects: z.record(z.object({ name: z.string().optional(), description: z.string().optional() })).optional(),
  goals: z.record(z.object({ name: z.string().optional(), description: z.string().optional() })).optional(),
});

export const companyTemplateBlueprintSchema = z.object({
  company: z
    .object({
      description: z.string().max(2000).optional(),
      budgetMonthlyCents: z.number().int().min(0).optional(),
      requireBoardApprovalForNewAgents: z.boolean().optional(),
      brandColor: z.string().max(32).optional(),
    })
    .optional(),
  agents: z.array(blueprintAgentSchema).default([]),
  skills: z.array(blueprintSkillSchema).default([]),
  projects: z.array(blueprintProjectSchema).default([]),
  goals: z.array(blueprintGoalSchema).optional().default([]),
  requiredSecrets: z.array(blueprintSecretReqSchema).default([]),
  locales: z.record(blueprintLocaleSchema).optional(),
});

export const createCompanyTemplateSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, "Slug must be lowercase alphanumeric with hyphens"),
  name: z.string().trim().min(1).max(128),
  description: z.string().max(2000).optional().nullable(),
  icon: z.string().max(64).optional().nullable(),
  category: z.string().max(64).optional().nullable(),
  version: z.string().max(32).optional().default("1.0.0"),
  blueprint: companyTemplateBlueprintSchema,
  enabled: z.boolean().optional().default(true),
});

export type CreateCompanyTemplate = z.infer<typeof createCompanyTemplateSchema>;

export const updateCompanyTemplateSchema = createCompanyTemplateSchema.partial();
export type UpdateCompanyTemplate = z.infer<typeof updateCompanyTemplateSchema>;

export const instantiateTemplateSchema = z.object({
  /** "create" = new company, "overwrite" = replace current, "merge" = add to current */
  mode: z.enum(["create", "overwrite", "merge"]).default("create"),
  /** Required for "create" mode; ignored otherwise */
  companyName: z.string().trim().min(1).max(128).optional(),
  /** Required for "overwrite" and "merge" modes */
  companyId: z.string().uuid().optional(),
  /** Locale for user-facing strings (e.g. "zh-CN"). Falls back to English defaults. */
  locale: z.string().max(10).optional(),
  /** Goal refKeys selected by the user. If omitted, all default goals are used. */
  selectedGoalRefs: z.array(z.string().min(1).max(64)).optional(),
  variables: z.record(z.string()).optional().default({}),
}).refine(
  (d) => d.mode === "create" ? !!d.companyName : !!d.companyId,
  { message: "companyName is required for create mode; companyId is required for overwrite/merge mode" },
);

export type InstantiateTemplate = z.infer<typeof instantiateTemplateSchema>;

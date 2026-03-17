import { pgTable, uuid, text, timestamp, integer, jsonb, boolean, index } from "drizzle-orm/pg-core";

export const companyTemplates = pgTable(
  "company_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    icon: text("icon"),
    category: text("category"),
    version: text("version").notNull().default("1.0.0"),
    blueprint: jsonb("blueprint").notNull().$type<CompanyTemplateBlueprint>(),
    builtIn: boolean("built_in").notNull().default(false),
    enabled: boolean("enabled").notNull().default(true),
    createdByUserId: text("created_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    slugIdx: index("company_templates_slug_idx").on(table.slug),
    categoryIdx: index("company_templates_category_idx").on(table.category),
  }),
);

/** JSON shape stored in the `blueprint` column. */
export interface CompanyTemplateBlueprint {
  company?: {
    description?: string;
    budgetMonthlyCents?: number;
    requireBoardApprovalForNewAgents?: boolean;
    brandColor?: string;
  };
  agents: Array<{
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
  }>;
  skills: Array<{
    slug: string;
    name: string;
    description?: string;
    content: string;
    enabled?: boolean;
    assignToAgents?: string[];
  }>;
  projects: Array<{
    name: string;
    description?: string;
    status?: string;
    color?: string;
    leadAgentRef?: string;
    workspace?: {
      name?: string;
      cwd?: string;
      repoUrl?: string;
      repoRef?: string;
    };
  }>;
  requiredSecrets: Array<{
    key: string;
    description: string;
    agentRef?: string;
    providerHint?: string;
  }>;
}

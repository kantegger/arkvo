import { pgTable, uuid, text, timestamp, jsonb, boolean, index } from "drizzle-orm/pg-core";
import { companies } from "./companies.js";

/**
 * Each step in a workflow template describes a task to create.
 * `dependsOn` references other steps by their zero-based index.
 */
export interface WorkflowTemplateStep {
  title: string;
  description?: string;
  assigneeAgentId?: string | null;
  assigneeRole?: string | null;
  skillId?: string | null;
  priority?: string;
  dependsOn: number[];
}

export const workflowTemplates = pgTable(
  "workflow_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    steps: jsonb("steps").notNull().$type<WorkflowTemplateStep[]>(),
    enabled: boolean("enabled").notNull().default(true),
    createdByUserId: text("created_by_user_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    companyIdx: index("workflow_templates_company_idx").on(table.companyId),
  }),
);

import { pgTable, uuid, timestamp, index, primaryKey } from "drizzle-orm/pg-core";
import { companies } from "./companies.js";
import { tasks } from "./tasks.js";

/**
 * Junction table for task dependency relationships (blockedBy).
 * taskId is "blocked by" blockedByTaskId — meaning taskId cannot proceed
 * until blockedByTaskId is done.
 */
export const taskDependencies = pgTable(
  "task_dependencies",
  {
    taskId: uuid("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
    blockedByTaskId: uuid("blocked_by_task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
    companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pk: primaryKey({ columns: [table.taskId, table.blockedByTaskId], name: "task_dependencies_pk" }),
    taskIdx: index("task_dependencies_task_idx").on(table.taskId),
    blockedByIdx: index("task_dependencies_blocked_by_idx").on(table.blockedByTaskId),
    companyIdx: index("task_dependencies_company_idx").on(table.companyId),
  }),
);

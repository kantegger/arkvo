import { eq, and, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { workflowTemplates, tasks, taskDependencies, companies } from "@arkvo/db";
import type { WorkflowTemplateStep } from "@arkvo/db";
import { notFound, unprocessable } from "../errors.js";

export function workflowTemplateService(db: Db) {
  return {
    list: (companyId: string) =>
      db.select().from(workflowTemplates).where(eq(workflowTemplates.companyId, companyId)),

    getById: (id: string) =>
      db
        .select()
        .from(workflowTemplates)
        .where(eq(workflowTemplates.id, id))
        .then((rows) => rows[0] ?? null),

    create: (
      companyId: string,
      data: {
        name: string;
        description?: string | null;
        steps: WorkflowTemplateStep[];
        enabled?: boolean;
        createdByUserId?: string | null;
      },
    ) =>
      db
        .insert(workflowTemplates)
        .values({
          companyId,
          name: data.name,
          description: data.description ?? null,
          steps: data.steps,
          enabled: data.enabled ?? true,
          createdByUserId: data.createdByUserId ?? null,
        })
        .returning()
        .then((rows) => rows[0]),

    update: (
      id: string,
      data: {
        name?: string;
        description?: string | null;
        steps?: WorkflowTemplateStep[];
        enabled?: boolean;
      },
    ) => {
      const values: Record<string, unknown> = { updatedAt: new Date() };
      if (data.name !== undefined) values.name = data.name;
      if (data.description !== undefined) values.description = data.description;
      if (data.steps !== undefined) values.steps = data.steps;
      if (data.enabled !== undefined) values.enabled = data.enabled;

      return db
        .update(workflowTemplates)
        .set(values)
        .where(eq(workflowTemplates.id, id))
        .returning()
        .then((rows) => rows[0] ?? null);
    },

    remove: (id: string) =>
      db
        .delete(workflowTemplates)
        .where(eq(workflowTemplates.id, id))
        .returning()
        .then((rows) => rows[0] ?? null),

    /**
     * Instantiate a workflow template into a chain of tasks with dependencies.
     * Creates one task per step, wires up dependsOn as task_dependencies.
     */
    instantiate: async (
      templateId: string,
      companyId: string,
      projectId: string,
      goalId?: string | null,
      createdByUserId?: string | null,
    ) => {
      const template = await db
        .select()
        .from(workflowTemplates)
        .where(and(eq(workflowTemplates.id, templateId), eq(workflowTemplates.companyId, companyId)))
        .then((rows) => rows[0] ?? null);

      if (!template) throw notFound("Workflow template not found");

      const steps = template.steps as WorkflowTemplateStep[];
      if (!steps || steps.length === 0) {
        throw unprocessable("Workflow template has no steps");
      }

      // Validate step dependsOn references
      for (let i = 0; i < steps.length; i++) {
        for (const dep of steps[i].dependsOn) {
          if (dep < 0 || dep >= steps.length || dep === i) {
            throw unprocessable(`Step ${i} has invalid dependency reference: ${dep}`);
          }
        }
      }

      // Create all tasks in a transaction, generating task numbers/identifiers
      return db.transaction(async (tx) => {
        const createdTaskIds: string[] = [];

        // Bulk-increment the company task counter
        const [company] = await tx
          .update(companies)
          .set({ taskCounter: sql`${companies.taskCounter} + ${steps.length}` })
          .where(eq(companies.id, companyId))
          .returning({ taskCounter: companies.taskCounter, taskPrefix: companies.taskPrefix });

        const baseNumber = company.taskCounter - steps.length + 1;

        for (let i = 0; i < steps.length; i++) {
          const step = steps[i];
          const taskNumber = baseNumber + i;
          const identifier = `${company.taskPrefix}-${taskNumber}`;

          const [task] = await tx
            .insert(tasks)
            .values({
              companyId,
              projectId,
              goalId: goalId ?? null,
              title: step.title,
              description: step.description ?? null,
              status: "backlog",
              priority: step.priority ?? "medium",
              assigneeAgentId: step.assigneeAgentId ?? null,
              createdByUserId: createdByUserId ?? null,
              taskNumber,
              identifier,
            })
            .returning();
          createdTaskIds.push(task.id);
        }

        // Wire up dependencies
        for (let i = 0; i < steps.length; i++) {
          for (const depIdx of steps[i].dependsOn) {
            await tx
              .insert(taskDependencies)
              .values({
                taskId: createdTaskIds[i],
                blockedByTaskId: createdTaskIds[depIdx],
                companyId,
              })
              .onConflictDoNothing();
          }
        }

        return {
          templateId: template.id,
          templateName: template.name,
          projectId,
          goalId: goalId ?? null,
          taskIds: createdTaskIds,
          taskCount: createdTaskIds.length,
        };
      });
    },
  };
}

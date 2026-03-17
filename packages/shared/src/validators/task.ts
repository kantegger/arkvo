import { z } from "zod";
import { TASK_PRIORITIES, TASK_STATUSES } from "../constants.js";

export const taskAssigneeAdapterOverridesSchema = z
  .object({
    adapterConfig: z.record(z.unknown()).optional(),
    useProjectWorkspace: z.boolean().optional(),
  })
  .strict();

export const createTaskSchema = z.object({
  projectId: z.string().uuid().optional().nullable(),
  goalId: z.string().uuid().optional().nullable(),
  parentId: z.string().uuid().optional().nullable(),
  title: z.string().min(1),
  description: z.string().optional().nullable(),
  status: z.enum(TASK_STATUSES).optional().default("backlog"),
  priority: z.enum(TASK_PRIORITIES).optional().default("medium"),
  assigneeAgentId: z.string().uuid().optional().nullable(),
  assigneeUserId: z.string().optional().nullable(),
  requestDepth: z.number().int().nonnegative().optional().default(0),
  billingCode: z.string().optional().nullable(),
  assigneeAdapterOverrides: taskAssigneeAdapterOverridesSchema.optional().nullable(),
  labelIds: z.array(z.string().uuid()).optional(),
});

export type CreateTask = z.infer<typeof createTaskSchema>;

export const createTaskLabelSchema = z.object({
  name: z.string().trim().min(1).max(48),
  color: z.string().regex(/^#(?:[0-9a-fA-F]{6})$/, "Color must be a 6-digit hex value"),
});

export type CreateTaskLabel = z.infer<typeof createTaskLabelSchema>;

export const updateTaskSchema = createTaskSchema.partial().extend({
  comment: z.string().min(1).optional(),
  hiddenAt: z.string().datetime().nullable().optional(),
});

export type UpdateTask = z.infer<typeof updateTaskSchema>;

export const checkoutTaskSchema = z.object({
  agentId: z.string().uuid(),
  expectedStatuses: z.array(z.enum(TASK_STATUSES)).nonempty(),
});

export type CheckoutTask = z.infer<typeof checkoutTaskSchema>;

export const addTaskCommentSchema = z.object({
  body: z.string().min(1),
  reopen: z.boolean().optional(),
  interrupt: z.boolean().optional(),
});

export type AddTaskComment = z.infer<typeof addTaskCommentSchema>;

export const linkTaskApprovalSchema = z.object({
  approvalId: z.string().uuid(),
});

export type LinkTaskApproval = z.infer<typeof linkTaskApprovalSchema>;

export const createTaskAttachmentMetadataSchema = z.object({
  taskCommentId: z.string().uuid().optional().nullable(),
});

export type CreateTaskAttachmentMetadata = z.infer<typeof createTaskAttachmentMetadataSchema>;

export const addTaskDependencySchema = z.object({
  blockedByTaskId: z.string().uuid(),
});

export type AddTaskDependency = z.infer<typeof addTaskDependencySchema>;

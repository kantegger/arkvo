import { z } from "zod";

export const createSkillSchema = z.object({
  name: z.string().trim().min(1).max(128),
  slug: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, "Slug must be lowercase alphanumeric with hyphens"),
  description: z.string().max(512).optional().nullable(),
  content: z.string().min(1).max(100_000),
  enabled: z.boolean().optional().default(true),
});

export type CreateSkill = z.infer<typeof createSkillSchema>;

export const updateSkillSchema = createSkillSchema.partial();

export type UpdateSkill = z.infer<typeof updateSkillSchema>;

export const assignAgentSkillSchema = z.object({
  skillId: z.string().uuid(),
});

export type AssignAgentSkill = z.infer<typeof assignAgentSkillSchema>;

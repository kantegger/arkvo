import { z } from "zod";

export const createWebhookSchema = z.object({
  url: z.string().url(),
  secret: z.string().min(8).max(256).optional().nullable(),
  eventFilters: z.array(z.string().min(1).max(128)).min(1).max(50),
  description: z.string().max(256).optional().nullable(),
  active: z.boolean().optional().default(true),
});

export type CreateWebhook = z.infer<typeof createWebhookSchema>;

export const updateWebhookSchema = createWebhookSchema.partial();

export type UpdateWebhook = z.infer<typeof updateWebhookSchema>;

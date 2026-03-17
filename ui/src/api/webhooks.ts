import type { Webhook, WebhookDelivery } from "@arkvo/shared";
import { api } from "./client";

export const webhooksApi = {
  list: (companyId: string) => api.get<Webhook[]>(`/companies/${companyId}/webhooks`),
  get: (id: string) => api.get<Webhook>(`/webhooks/${id}`),
  create: (companyId: string, data: {
    url: string;
    secret?: string | null;
    eventFilters: string[];
    description?: string | null;
    active?: boolean;
  }) => api.post<Webhook>(`/companies/${companyId}/webhooks`, data),
  update: (id: string, data: {
    url?: string;
    secret?: string | null;
    eventFilters?: string[];
    description?: string | null;
    active?: boolean;
  }) => api.patch<Webhook>(`/webhooks/${id}`, data),
  remove: (id: string) => api.delete<{ ok: true }>(`/webhooks/${id}`),
  listDeliveries: (id: string, limit?: number) =>
    api.get<WebhookDelivery[]>(`/webhooks/${id}/deliveries${limit ? `?limit=${limit}` : ""}`),
  retryDelivery: (deliveryId: string) =>
    api.post<{ ok: true }>(`/webhook-deliveries/${deliveryId}/retry`, {}),
  test: (id: string) => api.post<{ ok: true }>(`/webhooks/${id}/test`, {}),
};

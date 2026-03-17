export interface Webhook {
  id: string;
  companyId: string;
  url: string;
  secret: string | null;
  eventFilters: string[];
  description: string | null;
  active: boolean;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WebhookDelivery {
  id: string;
  webhookId: string;
  companyId: string;
  eventAction: string;
  payload: Record<string, unknown>;
  status: string;
  attemptCount: number;
  lastAttemptAt: Date | null;
  responseStatus: number | null;
  responseBody: string | null;
  error: string | null;
  nextRetryAt: Date | null;
  createdAt: Date;
}

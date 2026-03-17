import crypto from "node:crypto";
import type { Db } from "@arkvo/db";
import { webhooks, webhookDeliveries } from "@arkvo/db";
import { eq, and, lte } from "drizzle-orm";
import type { Webhook, WebhookDelivery } from "@arkvo/shared";

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [30_000, 120_000, 600_000]; // 30s, 2min, 10min
const RESPONSE_BODY_MAX = 1024;
const DELIVERY_TIMEOUT_MS = 10_000;

// ── helpers ──────────────────────────────────────────────────────────

function matchesFilter(action: string, filter: string): boolean {
  if (filter === "*") return true;
  if (filter.endsWith(".*")) {
    const prefix = filter.slice(0, -1); // "task."
    return action.startsWith(prefix);
  }
  return action === filter;
}

function matchesAnyFilter(action: string, filters: string[]): boolean {
  return filters.some((f) => matchesFilter(action, f));
}

function signPayload(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

// ── service factory ──────────────────────────────────────────────────

export function createWebhookService(db: Db) {
  async function list(companyId: string): Promise<Webhook[]> {
    return db.select().from(webhooks).where(eq(webhooks.companyId, companyId));
  }

  async function get(id: string): Promise<Webhook | undefined> {
    const [row] = await db.select().from(webhooks).where(eq(webhooks.id, id));
    return row;
  }

  async function create(
    companyId: string,
    data: {
      url: string;
      secret?: string | null;
      eventFilters: string[];
      description?: string | null;
      active?: boolean;
    },
    userId?: string,
  ): Promise<Webhook> {
    const [created] = await db
      .insert(webhooks)
      .values({
        companyId,
        url: data.url,
        secret: data.secret ?? null,
        eventFilters: data.eventFilters,
        description: data.description ?? null,
        active: data.active ?? true,
        createdByUserId: userId ?? null,
      })
      .returning();
    return created;
  }

  async function update(
    id: string,
    data: {
      url?: string;
      secret?: string | null;
      eventFilters?: string[];
      description?: string | null;
      active?: boolean;
    },
  ): Promise<Webhook> {
    const values: Record<string, unknown> = { updatedAt: new Date() };
    if (data.url !== undefined) values.url = data.url;
    if (data.secret !== undefined) values.secret = data.secret;
    if (data.eventFilters !== undefined) values.eventFilters = data.eventFilters;
    if (data.description !== undefined) values.description = data.description;
    if (data.active !== undefined) values.active = data.active;

    const [updated] = await db
      .update(webhooks)
      .set(values)
      .where(eq(webhooks.id, id))
      .returning();
    return updated;
  }

  async function remove(id: string): Promise<void> {
    await db.delete(webhooks).where(eq(webhooks.id, id));
  }

  async function listDeliveries(
    webhookId: string,
    limit = 50,
  ): Promise<WebhookDelivery[]> {
    return db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.webhookId, webhookId))
      .orderBy(webhookDeliveries.createdAt)
      .limit(limit);
  }

  async function deliver(deliveryId: string): Promise<void> {
    const [delivery] = await db
      .select()
      .from(webhookDeliveries)
      .where(eq(webhookDeliveries.id, deliveryId));
    if (!delivery || delivery.status === "success") return;

    const [webhook] = await db
      .select()
      .from(webhooks)
      .where(eq(webhooks.id, delivery.webhookId));
    if (!webhook || !webhook.active) {
      await db
        .update(webhookDeliveries)
        .set({ status: "skipped", lastAttemptAt: new Date() })
        .where(eq(webhookDeliveries.id, deliveryId));
      return;
    }

    const body = JSON.stringify({
      id: delivery.id,
      event: delivery.eventAction,
      payload: delivery.payload,
      timestamp: delivery.createdAt,
    });

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "Arkvo-Webhook/1.0",
      "X-Webhook-Event": delivery.eventAction,
      "X-Webhook-Delivery": delivery.id,
    };

    if (webhook.secret) {
      headers["X-Webhook-Signature"] = `sha256=${signPayload(body, webhook.secret)}`;
    }

    const attempt = delivery.attemptCount + 1;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), DELIVERY_TIMEOUT_MS);
      const res = await fetch(webhook.url, {
        method: "POST",
        headers,
        body,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const resBody = await res.text().catch(() => "");
      const truncatedBody = resBody.slice(0, RESPONSE_BODY_MAX);

      if (res.ok) {
        await db
          .update(webhookDeliveries)
          .set({
            status: "success",
            attemptCount: attempt,
            lastAttemptAt: new Date(),
            responseStatus: res.status,
            responseBody: truncatedBody,
            error: null,
            nextRetryAt: null,
          })
          .where(eq(webhookDeliveries.id, deliveryId));
      } else {
        const failed = attempt >= MAX_ATTEMPTS;
        await db
          .update(webhookDeliveries)
          .set({
            status: failed ? "failed" : "pending",
            attemptCount: attempt,
            lastAttemptAt: new Date(),
            responseStatus: res.status,
            responseBody: truncatedBody,
            error: `HTTP ${res.status}`,
            nextRetryAt: failed ? null : new Date(Date.now() + RETRY_DELAYS_MS[attempt - 1]!),
          })
          .where(eq(webhookDeliveries.id, deliveryId));
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      const failed = attempt >= MAX_ATTEMPTS;
      await db
        .update(webhookDeliveries)
        .set({
          status: failed ? "failed" : "pending",
          attemptCount: attempt,
          lastAttemptAt: new Date(),
          error: errMsg.slice(0, 512),
          nextRetryAt: failed ? null : new Date(Date.now() + RETRY_DELAYS_MS[attempt - 1]!),
        })
        .where(eq(webhookDeliveries.id, deliveryId));
    }
  }

  /** Enqueue webhook deliveries for matching webhooks, then deliver async */
  async function dispatch(
    companyId: string,
    action: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const activeHooks = await db
      .select()
      .from(webhooks)
      .where(and(eq(webhooks.companyId, companyId), eq(webhooks.active, true)));

    const matched = activeHooks.filter((h) => matchesAnyFilter(action, h.eventFilters));
    if (matched.length === 0) return;

    const rows = matched.map((h) => ({
      webhookId: h.id,
      companyId,
      eventAction: action,
      payload,
      status: "pending" as const,
    }));

    const inserted = await db.insert(webhookDeliveries).values(rows).returning();

    // Fire-and-forget delivery — don't block activity logging
    for (const d of inserted) {
      deliver(d.id).catch(() => {});
    }
  }

  /** Retry pending deliveries whose next_retry_at has passed */
  async function retryPending(): Promise<number> {
    const pending = await db
      .select()
      .from(webhookDeliveries)
      .where(
        and(
          eq(webhookDeliveries.status, "pending"),
          lte(webhookDeliveries.nextRetryAt, new Date()),
        ),
      )
      .limit(100);

    for (const d of pending) {
      deliver(d.id).catch(() => {});
    }
    return pending.length;
  }

  return { list, get, create, update, remove, listDeliveries, deliver, dispatch, retryPending };
}

/**
 * Start the retry loop for failed webhook deliveries.
 * Call once at server startup. Dispatch itself is triggered
 * from logActivity via setWebhookService.
 */
export function startWebhookDispatcher(db: Db): { stop: () => void } {
  const svc = createWebhookService(db);

  const retryInterval = setInterval(() => {
    svc.retryPending().catch(() => {});
  }, 60_000);

  return {
    stop() {
      clearInterval(retryInterval);
    },
  };
}

export type WebhookService = ReturnType<typeof createWebhookService>;

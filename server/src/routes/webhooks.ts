import { Router } from "express";
import type { Db } from "@arkvo/db";
import { createWebhookSchema, updateWebhookSchema } from "@arkvo/shared";
import { validate } from "../middleware/validate.js";
import { createWebhookService, logActivity } from "../services/index.js";
import { assertBoard, assertCompanyAccess, getActorInfo } from "./authz.js";

export function webhookRoutes(db: Db) {
  const router = Router();
  const svc = createWebhookService(db);

  // List webhooks for a company
  router.get("/companies/:companyId/webhooks", async (req, res) => {
    assertBoard(req);
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const hooks = await svc.list(companyId);
    // Strip secrets from response
    res.json(hooks.map((h) => ({ ...h, secret: h.secret ? "••••••••" : null })));
  });

  // Get single webhook
  router.get("/webhooks/:id", async (req, res) => {
    assertBoard(req);
    const hook = await svc.get(req.params.id as string);
    if (!hook) {
      res.status(404).json({ error: "Webhook not found" });
      return;
    }
    assertCompanyAccess(req, hook.companyId);
    res.json({ ...hook, secret: hook.secret ? "••••••••" : null });
  });

  // Create webhook
  router.post("/companies/:companyId/webhooks", validate(createWebhookSchema), async (req, res) => {
    assertBoard(req);
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);

    const hook = await svc.create(companyId, req.body, req.actor.userId ?? undefined);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: "webhook.created",
      entityType: "webhook",
      entityId: hook.id,
      details: { url: hook.url, eventFilters: hook.eventFilters },
    });

    res.status(201).json({ ...hook, secret: hook.secret ? "••••••••" : null });
  });

  // Update webhook
  router.patch("/webhooks/:id", validate(updateWebhookSchema), async (req, res) => {
    assertBoard(req);
    const hook = await svc.get(req.params.id as string);
    if (!hook) {
      res.status(404).json({ error: "Webhook not found" });
      return;
    }
    assertCompanyAccess(req, hook.companyId);

    const updated = await svc.update(hook.id, req.body);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: hook.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: "webhook.updated",
      entityType: "webhook",
      entityId: hook.id,
    });

    res.json({ ...updated, secret: updated.secret ? "••••••••" : null });
  });

  // Delete webhook
  router.delete("/webhooks/:id", async (req, res) => {
    assertBoard(req);
    const hook = await svc.get(req.params.id as string);
    if (!hook) {
      res.status(404).json({ error: "Webhook not found" });
      return;
    }
    assertCompanyAccess(req, hook.companyId);

    await svc.remove(hook.id);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: hook.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: "webhook.deleted",
      entityType: "webhook",
      entityId: hook.id,
      details: { url: hook.url },
    });

    res.json({ ok: true });
  });

  // List deliveries for a webhook
  router.get("/webhooks/:id/deliveries", async (req, res) => {
    assertBoard(req);
    const hook = await svc.get(req.params.id as string);
    if (!hook) {
      res.status(404).json({ error: "Webhook not found" });
      return;
    }
    assertCompanyAccess(req, hook.companyId);

    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const deliveries = await svc.listDeliveries(hook.id, limit);
    res.json(deliveries);
  });

  // Retry a specific delivery
  router.post("/webhook-deliveries/:id/retry", async (req, res) => {
    assertBoard(req);
    // Trigger re-delivery
    await svc.deliver(req.params.id as string);
    res.json({ ok: true });
  });

  // Test/ping a webhook
  router.post("/webhooks/:id/test", async (req, res) => {
    assertBoard(req);
    const hook = await svc.get(req.params.id as string);
    if (!hook) {
      res.status(404).json({ error: "Webhook not found" });
      return;
    }
    assertCompanyAccess(req, hook.companyId);

    await svc.dispatch(hook.companyId, "webhook.test", {
      message: "This is a test webhook delivery from Arkvo.",
    });

    res.json({ ok: true });
  });

  return router;
}

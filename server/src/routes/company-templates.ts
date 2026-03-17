import { Router } from "express";
import type { Db } from "@arkvo/db";
import {
  createCompanyTemplateSchema,
  updateCompanyTemplateSchema,
  instantiateTemplateSchema,
} from "@arkvo/shared";
import { companyTemplateService } from "../services/company-templates.js";
import { licenseService } from "../services/license.js";

export function companyTemplateRoutes(db: Db) {
  const router = Router();
  const svc = companyTemplateService(db);
  const licenseSvc = licenseService(db);

  // ── List templates (enabled only) ────────────────────────────
  router.get("/templates", async (_req, res, next) => {
    try {
      const templates = await svc.list();
      res.json(templates);
    } catch (err) {
      next(err);
    }
  });

  // ── List all templates (admin) ───────────────────────────────
  router.get("/templates/all", async (_req, res, next) => {
    try {
      const templates = await svc.listAll();
      res.json(templates);
    } catch (err) {
      next(err);
    }
  });

  // ── Get template by id ──────────────────────────────────────
  router.get("/templates/:id", async (req, res, next) => {
    try {
      const template = await svc.get(req.params.id);
      if (!template) {
        res.status(404).json({ error: "Template not found" });
        return;
      }
      res.json(template);
    } catch (err) {
      next(err);
    }
  });

  // ── Create template ─────────────────────────────────────────
  router.post("/templates", async (req, res, next) => {
    try {
      const data = createCompanyTemplateSchema.parse(req.body);

      // Check slug uniqueness
      const existing = await svc.getBySlug(data.slug);
      if (existing) {
        res.status(409).json({ error: `Template slug "${data.slug}" already exists` });
        return;
      }

      const userId =
        req.actor?.type === "board" ? req.actor.userId ?? undefined : undefined;
      const template = await svc.create(data, userId);
      res.status(201).json(template);
    } catch (err) {
      next(err);
    }
  });

  // ── Update template ─────────────────────────────────────────
  router.patch("/templates/:id", async (req, res, next) => {
    try {
      const data = updateCompanyTemplateSchema.parse(req.body);

      // Check slug uniqueness if changing
      if (data.slug) {
        const existing = await svc.getBySlug(data.slug);
        if (existing && existing.id !== req.params.id) {
          res.status(409).json({ error: `Template slug "${data.slug}" already exists` });
          return;
        }
      }

      const template = await svc.update(req.params.id, data);
      if (!template) {
        res.status(404).json({ error: "Template not found" });
        return;
      }
      res.json(template);
    } catch (err) {
      next(err);
    }
  });

  // ── Delete template ─────────────────────────────────────────
  router.delete("/templates/:id", async (req, res, next) => {
    try {
      const deleted = await svc.remove(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: "Template not found" });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── Instantiate (bootstrap) ─────────────────────────────────
  router.post("/bootstrap/:templateSlug", async (req, res, next) => {
    try {
      const template = await svc.getBySlug(req.params.templateSlug);
      if (!template) {
        res.status(404).json({ error: "Template not found" });
        return;
      }

      const { mode, companyName, companyId, locale, selectedGoalRefs } = instantiateTemplateSchema.parse(req.body);

      const userId =
        req.actor?.type === "board" ? req.actor.userId ?? undefined : undefined;
      const result = await svc.instantiate(template.id, { mode, companyName, companyId, userId, locale, selectedGoalRefs });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // ── Batch import (upsert by slug) ──────────────────────────
  router.post("/templates/import", async (req, res, next) => {
    try {
      const items = Array.isArray(req.body) ? req.body : [req.body];
      const results: Array<{ slug: string; id: string; action: "created" | "updated" }> = [];

      const userId =
        req.actor?.type === "board" ? req.actor.userId ?? undefined : undefined;

      for (const item of items) {
        const data = createCompanyTemplateSchema.parse(item);
        const existing = await svc.getBySlug(data.slug);
        if (existing) {
          await svc.update(existing.id, data);
          results.push({ slug: data.slug, id: existing.id, action: "updated" });
        } else {
          const created = await svc.create(data, userId);
          results.push({ slug: data.slug, id: created.id, action: "created" });
        }
      }

      res.status(200).json({ imported: results.length, results });
    } catch (err) {
      next(err);
    }
  });

  // ── Instantiate by ID ──────────────────────────────────────
  router.post("/templates/:id/instantiate", async (req, res, next) => {
    try {
      const { mode, companyName, companyId, locale, selectedGoalRefs } = instantiateTemplateSchema.parse(req.body);

      // Enforce company limit for "create" mode
      if (mode === "create") {
        const licenseCheck = await licenseSvc.canCreateCompany();
        if (!licenseCheck.allowed) {
          res.status(403).json({ error: licenseCheck.reason });
          return;
        }
      }

      const userId =
        req.actor?.type === "board" ? req.actor.userId ?? undefined : undefined;
      const result = await svc.instantiate(req.params.id, { mode, companyName, companyId, userId, locale, selectedGoalRefs });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

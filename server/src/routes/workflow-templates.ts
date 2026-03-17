import { Router } from "express";
import type { Db } from "@arkvo/db";
import { workflowTemplateService, logActivity } from "../services/index.js";
import { assertCompanyAccess, getActorInfo } from "./authz.js";

export function workflowTemplateRoutes(db: Db) {
  const router = Router();
  const svc = workflowTemplateService(db);

  router.get("/companies/:companyId/workflow-templates", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const templates = await svc.list(companyId);
    res.json(templates);
  });

  router.get("/workflow-templates/:id", async (req, res) => {
    const id = req.params.id as string;
    const template = await svc.getById(id);
    if (!template) {
      res.status(404).json({ error: "Workflow template not found" });
      return;
    }
    assertCompanyAccess(req, template.companyId);
    res.json(template);
  });

  router.post("/companies/:companyId/workflow-templates", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const actor = getActorInfo(req);

    const template = await svc.create(companyId, {
      ...req.body,
      createdByUserId: actor.actorType === "user" ? actor.actorId : null,
    });

    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "workflow_template.created",
      entityType: "workflow_template",
      entityId: template.id,
      details: { name: template.name, stepCount: (template.steps as unknown[]).length },
    });

    res.status(201).json(template);
  });

  router.patch("/workflow-templates/:id", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Workflow template not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const template = await svc.update(id, req.body);
    if (!template) {
      res.status(404).json({ error: "Workflow template not found" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: existing.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "workflow_template.updated",
      entityType: "workflow_template",
      entityId: template.id,
      details: { name: template.name },
    });

    res.json(template);
  });

  router.delete("/workflow-templates/:id", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Workflow template not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const template = await svc.remove(id);
    if (!template) {
      res.status(404).json({ error: "Workflow template not found" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: existing.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "workflow_template.deleted",
      entityType: "workflow_template",
      entityId: template.id,
    });

    res.json(template);
  });

  router.post("/workflow-templates/:id/instantiate", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Workflow template not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);

    const { projectId, goalId } = req.body as { projectId: string; goalId?: string };
    if (!projectId) {
      res.status(422).json({ error: "projectId is required" });
      return;
    }

    const actor = getActorInfo(req);
    const result = await svc.instantiate(
      id,
      existing.companyId,
      projectId,
      goalId ?? null,
      actor.actorType === "user" ? actor.actorId : null,
    );

    await logActivity(db, {
      companyId: existing.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "workflow_template.instantiated",
      entityType: "workflow_template",
      entityId: id,
      details: { projectId, goalId, taskCount: result.taskCount },
    });

    res.status(201).json(result);
  });

  return router;
}

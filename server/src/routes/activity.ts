import { Router } from "express";
import { z } from "zod";
import type { Db } from "@arkvo/db";
import { validate } from "../middleware/validate.js";
import { activityService } from "../services/activity.js";
import { assertBoard, assertCompanyAccess } from "./authz.js";
import { taskService } from "../services/index.js";
import { sanitizeRecord } from "../redaction.js";

const createActivitySchema = z.object({
  actorType: z.enum(["agent", "user", "system"]).optional().default("system"),
  actorId: z.string().min(1),
  action: z.string().min(1),
  entityType: z.string().min(1),
  entityId: z.string().min(1),
  agentId: z.string().uuid().optional().nullable(),
  details: z.record(z.unknown()).optional().nullable(),
});

export function activityRoutes(db: Db) {
  const router = Router();
  const svc = activityService(db);
  const taskSvc = taskService(db);

  router.get("/companies/:companyId/activity", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);

    const filters = {
      companyId,
      agentId: req.query.agentId as string | undefined,
      entityType: req.query.entityType as string | undefined,
      entityId: req.query.entityId as string | undefined,
    };
    const result = await svc.list(filters);
    res.json(result);
  });

  router.post("/companies/:companyId/activity", validate(createActivitySchema), async (req, res) => {
    assertBoard(req);
    const companyId = req.params.companyId as string;
    const event = await svc.create({
      companyId,
      ...req.body,
      details: req.body.details ? sanitizeRecord(req.body.details) : null,
    });
    res.status(201).json(event);
  });

  // Resolve task identifiers (e.g. "PAP-39") to UUIDs
  router.param("id", async (req, res, next, rawId) => {
    try {
      if (/^[A-Z]+-\d+$/i.test(rawId)) {
        const task = await taskSvc.getByIdentifier(rawId);
        if (task) {
          req.params.id = task.id;
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  });

  router.get("/tasks/:id/activity", async (req, res) => {
    const id = req.params.id as string;
    const task = await taskSvc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const result = await svc.forTask(id);
    res.json(result);
  });

  router.get("/tasks/:id/runs", async (req, res) => {
    const id = req.params.id as string;
    const task = await taskSvc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const result = await svc.runsForTask(task.companyId, id);
    res.json(result);
  });

  router.get("/heartbeat-runs/:runId/tasks", async (req, res) => {
    const runId = req.params.runId as string;
    const result = await svc.tasksForRun(runId);
    res.json(result);
  });

  return router;
}

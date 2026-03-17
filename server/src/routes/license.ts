import { Router } from "express";
import type { Db } from "@arkvo/db";
import { licenseService, logActivity } from "../services/index.js";
import { assertBoard, assertCompanyAccess, getActorInfo } from "./authz.js";

export function licenseRoutes(db: Db) {
  const router = Router();
  const svc = licenseService(db);

  // ── Instance-level endpoints ──────────────────────────────────────

  // GET /license — current instance license status
  router.get("/license", async (req, res) => {
    const machineId = req.query.machineId as string | undefined;
    const status = await svc.getStatus(machineId);
    res.json(status);
  });

  // POST /license — activate a license key (instance-level)
  router.post("/license", async (req, res) => {
    assertBoard(req);

    const { key, machineId, machineName } = req.body as {
      key?: string;
      machineId?: string;
      machineName?: string;
    };
    if (!key || typeof key !== "string" || key.trim().length === 0) {
      res.status(400).json({ error: "License key is required." });
      return;
    }

    const result = await svc.activate(key, machineId, machineName);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    res.json(result.status);
  });

  // DELETE /license — deactivate license (revert to trial)
  router.delete("/license", async (req, res) => {
    assertBoard(req);

    const machineId = req.query.machineId as string | undefined;
    const status = await svc.deactivate(machineId);

    res.json(status);
  });

  // POST /license/release-device — release a specific device
  router.post("/license/release-device", async (req, res) => {
    assertBoard(req);

    const { targetMachineId, machineId } = req.body as {
      targetMachineId?: string;
      machineId?: string;
    };
    if (!targetMachineId) {
      res.status(400).json({ error: "targetMachineId is required." });
      return;
    }

    const status = await svc.releaseDevice(targetMachineId, machineId);

    res.json(status);
  });

  // ── Legacy per-company endpoints (delegate to instance license) ───

  router.get("/companies/:companyId/license", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const status = await svc.getStatus();
    res.json(status);
  });

  router.post("/companies/:companyId/license", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    assertBoard(req);

    const { key } = req.body as { key?: string };
    if (!key || typeof key !== "string" || key.trim().length === 0) {
      res.status(400).json({ error: "License key is required." });
      return;
    }

    const result = await svc.activate(key);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: "license.activated",
      entityType: "company",
      entityId: companyId,
      details: { tier: result.status.tier },
    });

    res.json(result.status);
  });

  router.delete("/companies/:companyId/license", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    assertBoard(req);

    const status = await svc.deactivate();

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: "license.deactivated",
      entityType: "company",
      entityId: companyId,
    });

    res.json(status);
  });

  return router;
}

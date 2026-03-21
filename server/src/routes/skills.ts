import { Router } from "express";
import type { Db } from "@arkvo/db";
import { createSkillSchema, updateSkillSchema, assignAgentSkillSchema } from "@arkvo/shared";
import { validate } from "../middleware/validate.js";
import { skillService, logActivity } from "../services/index.js";
import { assertBoard, assertCompanyAccess, getActorInfo } from "./authz.js";

export function skillRoutes(db: Db) {
  const router = Router();
  const svc = skillService(db);

  // ── Company-level skill CRUD ───────────────────────────────────

  router.get("/companies/:companyId/skills", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const rows = await svc.listWithAgents(companyId);
    res.json(rows);
  });

  // ── Skill catalog (built-in template skills not yet in company) ──
  router.get("/companies/:companyId/skills/catalog", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const catalog = await svc.catalogSkills(companyId);
    res.json(catalog);
  });

  router.get("/skills/:id", async (req, res) => {
    const skill = await svc.get(req.params.id as string);
    if (!skill) {
      res.status(404).json({ error: "Skill not found" });
      return;
    }
    assertCompanyAccess(req, skill.companyId);
    res.json(skill);
  });

  router.post("/companies/:companyId/skills", validate(createSkillSchema), async (req, res) => {
    assertBoard(req);
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);

    // Check slug uniqueness
    const existing = await svc.getBySlug(companyId, req.body.slug);
    if (existing) {
      res.status(409).json({ error: `Skill with slug "${req.body.slug}" already exists` });
      return;
    }

    const skill = await svc.create(companyId, req.body, req.actor.userId ?? undefined);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: "skill.created",
      entityType: "skill",
      entityId: skill.id,
      details: { name: skill.name, slug: skill.slug },
    });

    res.status(201).json(skill);
  });

  router.patch("/skills/:id", validate(updateSkillSchema), async (req, res) => {
    assertBoard(req);
    const skill = await svc.get(req.params.id as string);
    if (!skill) {
      res.status(404).json({ error: "Skill not found" });
      return;
    }
    assertCompanyAccess(req, skill.companyId);

    // Check slug uniqueness if changing
    if (req.body.slug && req.body.slug !== skill.slug) {
      const existing = await svc.getBySlug(skill.companyId, req.body.slug);
      if (existing) {
        res.status(409).json({ error: `Skill with slug "${req.body.slug}" already exists` });
        return;
      }
    }

    const updated = await svc.update(skill.id, req.body);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: skill.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: "skill.updated",
      entityType: "skill",
      entityId: skill.id,
      details: { name: updated.name },
    });

    res.json(updated);
  });

  router.delete("/skills/:id", async (req, res) => {
    assertBoard(req);
    const skill = await svc.get(req.params.id as string);
    if (!skill) {
      res.status(404).json({ error: "Skill not found" });
      return;
    }
    assertCompanyAccess(req, skill.companyId);

    await svc.remove(skill.id);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: skill.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      action: "skill.deleted",
      entityType: "skill",
      entityId: skill.id,
      details: { name: skill.name },
    });

    res.json({ ok: true });
  });

  // ── Agent skill assignments ────────────────────────────────────

  router.get("/agents/:agentId/skills", async (req, res) => {
    const agentId = req.params.agentId as string;
    const skills = await svc.listAgentSkills(agentId);
    res.json(skills);
  });

  router.post(
    "/agents/:agentId/skills",
    validate(assignAgentSkillSchema),
    async (req, res) => {
      assertBoard(req);
      const agentId = req.params.agentId as string;

      const skill = await svc.get(req.body.skillId);
      if (!skill) {
        res.status(404).json({ error: "Skill not found" });
        return;
      }
      assertCompanyAccess(req, skill.companyId);

      await svc.assignSkill(agentId, skill.id, skill.companyId);

      const actor = getActorInfo(req);
      await logActivity(db, {
        companyId: skill.companyId,
        actorType: actor.actorType,
        actorId: actor.actorId,
        agentId: agentId,
        action: "agent.skill_assigned",
        entityType: "agent",
        entityId: agentId,
        details: { skillId: skill.id, skillName: skill.name },
      });

      res.status(201).json({ ok: true });
    },
  );

  router.delete("/agents/:agentId/skills/:skillId", async (req, res) => {
    assertBoard(req);
    const agentId = req.params.agentId as string;
    const skillId = req.params.skillId as string;

    const skill = await svc.get(skillId);
    if (!skill) {
      res.status(404).json({ error: "Skill not found" });
      return;
    }
    assertCompanyAccess(req, skill.companyId);

    await svc.unassignSkill(agentId, skillId);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: skill.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: agentId,
      action: "agent.skill_unassigned",
      entityType: "agent",
      entityId: agentId,
      details: { skillId: skill.id, skillName: skill.name },
    });

    res.json({ ok: true });
  });

  return router;
}

import { Router, type Request, type Response } from "express";
import multer from "multer";
import type { Db } from "@arkvo/db";
import {
  addTaskCommentSchema,
  addTaskDependencySchema,
  createTaskAttachmentMetadataSchema,
  createTaskLabelSchema,
  checkoutTaskSchema,
  createTaskSchema,
  linkTaskApprovalSchema,
  updateTaskSchema,
} from "@arkvo/shared";
import type { StorageService } from "../storage/types.js";
import { validate } from "../middleware/validate.js";
import {
  accessService,
  agentService,
  goalService,
  heartbeatService,
  taskApprovalService,
  taskService,
  logActivity,
  projectService,
} from "../services/index.js";
import { logger } from "../middleware/logger.js";
import { forbidden, HttpError, unauthorized } from "../errors.js";
import { assertCompanyAccess, getActorInfo } from "./authz.js";
import { shouldWakeAssigneeOnCheckout } from "./tasks-checkout-wakeup.js";

const MAX_ATTACHMENT_BYTES = Number(process.env.ARKVO_ATTACHMENT_MAX_BYTES) || 10 * 1024 * 1024;
const ALLOWED_ATTACHMENT_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

export function taskRoutes(db: Db, storage: StorageService) {
  const router = Router();
  const svc = taskService(db);
  const access = accessService(db);
  const heartbeat = heartbeatService(db);
  const agentsSvc = agentService(db);
  const projectsSvc = projectService(db);
  const goalsSvc = goalService(db);
  const taskApprovalsSvc = taskApprovalService(db);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 },
  });

  function withContentPath<T extends { id: string }>(attachment: T) {
    return {
      ...attachment,
      contentPath: `/api/attachments/${attachment.id}/content`,
    };
  }

  async function runSingleFileUpload(req: Request, res: Response) {
    await new Promise<void>((resolve, reject) => {
      upload.single("file")(req, res, (err: unknown) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  async function assertCanManageTaskApprovalLinks(req: Request, res: Response, companyId: string) {
    assertCompanyAccess(req, companyId);
    if (req.actor.type === "board") return true;
    if (!req.actor.agentId) {
      res.status(403).json({ error: "Agent authentication required" });
      return false;
    }
    const actorAgent = await agentsSvc.getById(req.actor.agentId);
    if (!actorAgent || actorAgent.companyId !== companyId) {
      res.status(403).json({ error: "Forbidden" });
      return false;
    }
    if (actorAgent.role === "ceo" || Boolean(actorAgent.permissions?.canCreateAgents)) return true;
    res.status(403).json({ error: "Missing permission to link approvals" });
    return false;
  }

  function canCreateAgentsLegacy(agent: { permissions: Record<string, unknown> | null | undefined; role: string }) {
    if (agent.role === "ceo") return true;
    if (!agent.permissions || typeof agent.permissions !== "object") return false;
    return Boolean((agent.permissions as Record<string, unknown>).canCreateAgents);
  }

  async function assertCanAssignTasks(req: Request, companyId: string) {
    assertCompanyAccess(req, companyId);
    if (req.actor.type === "board") {
      if (req.actor.source === "local_implicit" || req.actor.isInstanceAdmin) return;
      const allowed = await access.canUser(companyId, req.actor.userId, "tasks:assign");
      if (!allowed) throw forbidden("Missing permission: tasks:assign");
      return;
    }
    if (req.actor.type === "agent") {
      if (!req.actor.agentId) throw forbidden("Agent authentication required");
      const allowedByGrant = await access.hasPermission(companyId, "agent", req.actor.agentId, "tasks:assign");
      if (allowedByGrant) return;
      const actorAgent = await agentsSvc.getById(req.actor.agentId);
      if (actorAgent && actorAgent.companyId === companyId && canCreateAgentsLegacy(actorAgent)) return;
      throw forbidden("Missing permission: tasks:assign");
    }
    throw unauthorized();
  }

  function requireAgentRunId(req: Request, res: Response) {
    if (req.actor.type !== "agent") return null;
    const runId = req.actor.runId?.trim();
    if (runId) return runId;
    res.status(401).json({ error: "Agent run id required" });
    return null;
  }

  async function assertAgentRunCheckoutOwnership(
    req: Request,
    res: Response,
    task: { id: string; companyId: string; status: string; assigneeAgentId: string | null },
  ) {
    if (req.actor.type !== "agent") return true;
    const actorAgentId = req.actor.agentId;
    if (!actorAgentId) {
      res.status(403).json({ error: "Agent authentication required" });
      return false;
    }
    if (task.status !== "in_progress" || task.assigneeAgentId !== actorAgentId) {
      return true;
    }
    const runId = requireAgentRunId(req, res);
    if (!runId) return false;
    const ownership = await svc.assertCheckoutOwner(task.id, actorAgentId, runId);
    if (ownership.adoptedFromRunId) {
      const actor = getActorInfo(req);
      await logActivity(db, {
        companyId: task.companyId,
        actorType: actor.actorType,
        actorId: actor.actorId,
        agentId: actor.agentId,
        runId: actor.runId,
        action: "task.checkout_lock_adopted",
        entityType: "task",
        entityId: task.id,
        details: {
          previousCheckoutRunId: ownership.adoptedFromRunId,
          checkoutRunId: runId,
          reason: "stale_checkout_run",
        },
      });
    }
    return true;
  }

  async function normalizeTaskIdentifier(rawId: string): Promise<string> {
    if (/^[A-Z]+-\d+$/i.test(rawId)) {
      const task = await svc.getByIdentifier(rawId);
      if (task) {
        return task.id;
      }
    }
    return rawId;
  }

  // Resolve task identifiers (e.g. "PAP-39") to UUIDs for all /tasks/:id routes
  router.param("id", async (req, res, next, rawId) => {
    try {
      req.params.id = await normalizeTaskIdentifier(rawId);
      next();
    } catch (err) {
      next(err);
    }
  });

  // Resolve task identifiers (e.g. "PAP-39") to UUIDs for company-scoped attachment routes.
  router.param("taskId", async (req, res, next, rawId) => {
    try {
      req.params.taskId = await normalizeTaskIdentifier(rawId);
      next();
    } catch (err) {
      next(err);
    }
  });

  // Common malformed path when companyId is empty in "/api/companies/{companyId}/tasks".
  router.get("/tasks", (_req, res) => {
    res.status(400).json({
      error: "Missing companyId in path. Use /api/companies/{companyId}/tasks.",
    });
  });

  router.get("/companies/:companyId/tasks", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const assigneeUserFilterRaw = req.query.assigneeUserId as string | undefined;
    const touchedByUserFilterRaw = req.query.touchedByUserId as string | undefined;
    const unreadForUserFilterRaw = req.query.unreadForUserId as string | undefined;
    const assigneeUserId =
      assigneeUserFilterRaw === "me" && req.actor.type === "board"
        ? req.actor.userId
        : assigneeUserFilterRaw;
    const touchedByUserId =
      touchedByUserFilterRaw === "me" && req.actor.type === "board"
        ? req.actor.userId
        : touchedByUserFilterRaw;
    const unreadForUserId =
      unreadForUserFilterRaw === "me" && req.actor.type === "board"
        ? req.actor.userId
        : unreadForUserFilterRaw;

    if (assigneeUserFilterRaw === "me" && (!assigneeUserId || req.actor.type !== "board")) {
      res.status(403).json({ error: "assigneeUserId=me requires board authentication" });
      return;
    }
    if (touchedByUserFilterRaw === "me" && (!touchedByUserId || req.actor.type !== "board")) {
      res.status(403).json({ error: "touchedByUserId=me requires board authentication" });
      return;
    }
    if (unreadForUserFilterRaw === "me" && (!unreadForUserId || req.actor.type !== "board")) {
      res.status(403).json({ error: "unreadForUserId=me requires board authentication" });
      return;
    }

    const result = await svc.list(companyId, {
      status: req.query.status as string | undefined,
      assigneeAgentId: req.query.assigneeAgentId as string | undefined,
      assigneeUserId,
      touchedByUserId,
      unreadForUserId,
      projectId: req.query.projectId as string | undefined,
      labelId: req.query.labelId as string | undefined,
      q: req.query.q as string | undefined,
    });
    res.json(result);
  });

  router.get("/companies/:companyId/labels", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const result = await svc.listLabels(companyId);
    res.json(result);
  });

  router.post("/companies/:companyId/labels", validate(createTaskLabelSchema), async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const label = await svc.createLabel(companyId, req.body);
    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "label.created",
      entityType: "label",
      entityId: label.id,
      details: { name: label.name, color: label.color },
    });
    res.status(201).json(label);
  });

  router.delete("/labels/:labelId", async (req, res) => {
    const labelId = req.params.labelId as string;
    const existing = await svc.getLabelById(labelId);
    if (!existing) {
      res.status(404).json({ error: "Label not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const removed = await svc.deleteLabel(labelId);
    if (!removed) {
      res.status(404).json({ error: "Label not found" });
      return;
    }
    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: removed.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "label.deleted",
      entityType: "label",
      entityId: removed.id,
      details: { name: removed.name, color: removed.color },
    });
    res.json(removed);
  });

  router.get("/tasks/:id", async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const [ancestors, project, goal, mentionedProjectIds, dependents] = await Promise.all([
      svc.getAncestors(task.id),
      task.projectId ? projectsSvc.getById(task.projectId) : null,
      task.goalId ? goalsSvc.getById(task.goalId) : null,
      svc.findMentionedProjectIds(task.id),
      svc.listDependents(task.id),
    ]);
    const mentionedProjects = mentionedProjectIds.length > 0
      ? await projectsSvc.listByIds(task.companyId, mentionedProjectIds)
      : [];
    res.json({ ...task, ancestors, project: project ?? null, goal: goal ?? null, mentionedProjects, dependents });
  });

  router.post("/tasks/:id/read", async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    if (req.actor.type !== "board") {
      res.status(403).json({ error: "Board authentication required" });
      return;
    }
    if (!req.actor.userId) {
      res.status(403).json({ error: "Board user context required" });
      return;
    }
    const readState = await svc.markRead(task.companyId, task.id, req.actor.userId, new Date());
    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: task.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.read_marked",
      entityType: "task",
      entityId: task.id,
      details: { userId: req.actor.userId, lastReadAt: readState.lastReadAt },
    });
    res.json(readState);
  });

  router.get("/tasks/:id/approvals", async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const approvals = await taskApprovalsSvc.listApprovalsForTask(id);
    res.json(approvals);
  });

  router.post("/tasks/:id/approvals", validate(linkTaskApprovalSchema), async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    if (!(await assertCanManageTaskApprovalLinks(req, res, task.companyId))) return;

    const actor = getActorInfo(req);
    await taskApprovalsSvc.link(id, req.body.approvalId, {
      agentId: actor.agentId,
      userId: actor.actorType === "user" ? actor.actorId : null,
    });

    await logActivity(db, {
      companyId: task.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.approval_linked",
      entityType: "task",
      entityId: task.id,
      details: { approvalId: req.body.approvalId },
    });

    const approvals = await taskApprovalsSvc.listApprovalsForTask(id);
    res.status(201).json(approvals);
  });

  router.delete("/tasks/:id/approvals/:approvalId", async (req, res) => {
    const id = req.params.id as string;
    const approvalId = req.params.approvalId as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    if (!(await assertCanManageTaskApprovalLinks(req, res, task.companyId))) return;

    await taskApprovalsSvc.unlink(id, approvalId);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: task.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.approval_unlinked",
      entityType: "task",
      entityId: task.id,
      details: { approvalId },
    });

    res.json({ ok: true });
  });

  // -----------------------------------------------------------------------
  // Dependencies (blockedBy)
  // -----------------------------------------------------------------------

  router.get("/tasks/:id/dependencies", async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const deps = await svc.listDependencies(id);
    res.json(deps);
  });

  router.get("/tasks/:id/dependents", async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const dependents = await svc.listDependents(id);
    res.json(dependents);
  });

  router.post("/tasks/:id/dependencies", validate(addTaskDependencySchema), async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const result = await svc.addDependency(id, req.body.blockedByTaskId);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: task.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.dependency_added",
      entityType: "task",
      entityId: task.id,
      details: { blockedByTaskId: req.body.blockedByTaskId },
    });

    res.status(201).json(result);
  });

  router.delete("/tasks/:id/dependencies/:blockedByTaskId", async (req, res) => {
    const id = req.params.id as string;
    const blockedByTaskId = req.params.blockedByTaskId as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const removed = await svc.removeDependency(id, blockedByTaskId);
    if (!removed) {
      res.status(404).json({ error: "Dependency not found" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: task.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.dependency_removed",
      entityType: "task",
      entityId: task.id,
      details: { blockedByTaskId },
    });

    res.json({ ok: true });
  });

  router.post("/companies/:companyId/tasks", validate(createTaskSchema), async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    if (req.body.assigneeAgentId || req.body.assigneeUserId) {
      await assertCanAssignTasks(req, companyId);
    }

    // Require projectId when assigning to an agent
    if (req.body.assigneeAgentId && !req.body.projectId) {
      res.status(422).json({
        error: "Agent-assigned tasks require a project. Please select a project before assigning to an agent.",
      });
      return;
    }

    // Warn when assigning an agent to a project without a configured workspace
    if (req.body.assigneeAgentId && req.body.projectId) {
      const workspaces = await projectsSvc.listWorkspaces(req.body.projectId);
      if (workspaces.length === 0) {
        res.setHeader(
          "X-Arkvo-Warning",
          "Project has no workspace configured. The agent will use a fallback directory.",
        );
      }
    }

    const actor = getActorInfo(req);
    const task = await svc.create(companyId, {
      ...req.body,
      createdByAgentId: actor.agentId,
      createdByUserId: actor.actorType === "user" ? actor.actorId : null,
    });

    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.created",
      entityType: "task",
      entityId: task.id,
      details: { title: task.title, identifier: task.identifier },
    });

    if (task.assigneeAgentId && task.status !== "backlog") {
      void heartbeat
        .wakeup(task.assigneeAgentId, {
          source: "assignment",
          triggerDetail: "system",
          reason: "task_assigned",
          payload: { taskId: task.id, mutation: "create" },
          requestedByActorType: actor.actorType,
          requestedByActorId: actor.actorId,
          contextSnapshot: { taskId: task.id, source: "task.create" },
        })
        .catch((err) => logger.warn({ err, taskId: task.id }, "failed to wake assignee on task create"));
    }

    res.status(201).json(task);
  });

  router.patch("/tasks/:id", validate(updateTaskSchema), async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const assigneeWillChange =
      (req.body.assigneeAgentId !== undefined && req.body.assigneeAgentId !== existing.assigneeAgentId) ||
      (req.body.assigneeUserId !== undefined && req.body.assigneeUserId !== existing.assigneeUserId);

    const isAgentReturningTaskToCreator =
      req.actor.type === "agent" &&
      !!req.actor.agentId &&
      existing.assigneeAgentId === req.actor.agentId &&
      req.body.assigneeAgentId === null &&
      typeof req.body.assigneeUserId === "string" &&
      !!existing.createdByUserId &&
      req.body.assigneeUserId === existing.createdByUserId;

    if (assigneeWillChange) {
      if (!isAgentReturningTaskToCreator) {
        await assertCanAssignTasks(req, existing.companyId);
      }
    }
    if (!(await assertAgentRunCheckoutOwnership(req, res, existing))) return;

    const { comment: commentBody, hiddenAt: hiddenAtRaw, ...updateFields } = req.body;
    if (hiddenAtRaw !== undefined) {
      updateFields.hiddenAt = hiddenAtRaw ? new Date(hiddenAtRaw) : null;
    }
    let task;
    try {
      task = await svc.update(id, updateFields);
    } catch (err) {
      if (err instanceof HttpError && err.status === 422) {
        logger.warn(
          {
            taskId: id,
            companyId: existing.companyId,
            assigneePatch: {
              assigneeAgentId:
                req.body.assigneeAgentId === undefined ? "__omitted__" : req.body.assigneeAgentId,
              assigneeUserId:
                req.body.assigneeUserId === undefined ? "__omitted__" : req.body.assigneeUserId,
            },
            currentAssignee: {
              assigneeAgentId: existing.assigneeAgentId,
              assigneeUserId: existing.assigneeUserId,
            },
            error: err.message,
            details: err.details,
          },
          "task update rejected with 422",
        );
      }
      throw err;
    }
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }

    // Build activity details with previous values for changed fields
    const previous: Record<string, unknown> = {};
    for (const key of Object.keys(updateFields)) {
      if (key in existing && (existing as Record<string, unknown>)[key] !== (updateFields as Record<string, unknown>)[key]) {
        previous[key] = (existing as Record<string, unknown>)[key];
      }
    }

    const actor = getActorInfo(req);
    const hasFieldChanges = Object.keys(previous).length > 0;
    await logActivity(db, {
      companyId: task.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.updated",
      entityType: "task",
      entityId: task.id,
      details: {
        ...updateFields,
        identifier: task.identifier,
        ...(commentBody ? { source: "comment" } : {}),
        _previous: hasFieldChanges ? previous : undefined,
      },
    });

    let comment = null;
    if (commentBody) {
      comment = await svc.addComment(id, commentBody, {
        agentId: actor.agentId ?? undefined,
        userId: actor.actorType === "user" ? actor.actorId : undefined,
      });

      await logActivity(db, {
        companyId: task.companyId,
        actorType: actor.actorType,
        actorId: actor.actorId,
        agentId: actor.agentId,
        runId: actor.runId,
        action: "task.comment_added",
        entityType: "task",
        entityId: task.id,
        details: {
          commentId: comment.id,
          bodySnippet: comment.body.slice(0, 120),
          identifier: task.identifier,
          taskTitle: task.title,
          ...(hasFieldChanges ? { updated: true } : {}),
        },
      });

    }

    const assigneeChanged = assigneeWillChange;
    const statusChangedFromBacklog =
      existing.status === "backlog" &&
      task.status !== "backlog" &&
      req.body.status !== undefined;

    // Merge all wakeups from this update into one enqueue per agent to avoid duplicate runs.
    void (async () => {
      const wakeups = new Map<string, Parameters<typeof heartbeat.wakeup>[1]>();

      if (assigneeChanged && task.assigneeAgentId && task.status !== "backlog") {
        wakeups.set(task.assigneeAgentId, {
          source: "assignment",
          triggerDetail: "system",
          reason: "task_assigned",
          payload: { taskId: task.id, mutation: "update" },
          requestedByActorType: actor.actorType,
          requestedByActorId: actor.actorId,
          contextSnapshot: { taskId: task.id, source: "task.update" },
        });
      }

      if (!assigneeChanged && statusChangedFromBacklog && task.assigneeAgentId) {
        wakeups.set(task.assigneeAgentId, {
          source: "automation",
          triggerDetail: "system",
          reason: "task_status_changed",
          payload: { taskId: task.id, mutation: "update" },
          requestedByActorType: actor.actorType,
          requestedByActorId: actor.actorId,
          contextSnapshot: { taskId: task.id, source: "task.status_change" },
        });
      }

      if (commentBody && comment) {
        let mentionedIds: string[] = [];
        try {
          mentionedIds = await svc.findMentionedAgents(task.companyId, commentBody);
        } catch (err) {
          logger.warn({ err, taskId: id }, "failed to resolve @-mentions");
        }

        for (const mentionedId of mentionedIds) {
          if (wakeups.has(mentionedId)) continue;
          if (actor.actorType === "agent" && actor.actorId === mentionedId) continue;
          wakeups.set(mentionedId, {
            source: "automation",
            triggerDetail: "system",
            reason: "task_comment_mentioned",
            payload: { taskId: id, commentId: comment.id },
            requestedByActorType: actor.actorType,
            requestedByActorId: actor.actorId,
            contextSnapshot: {
              taskId: id,
              commentId: comment.id,
              wakeCommentId: comment.id,
              wakeReason: "task_comment_mentioned",
              source: "comment.mention",
            },
          });
        }
      }

      for (const [agentId, wakeup] of wakeups.entries()) {
        heartbeat
          .wakeup(agentId, wakeup)
          .catch((err) => logger.warn({ err, taskId: task.id, agentId }, "failed to wake agent on task update"));
      }

      // Task completion advancement: wake dependents and parent when task → done
      if (req.body.status === "done" && existing.status !== "done") {
        try {
          const completionTargets = await svc.getCompletionWakeTargets(task.id);
          for (const target of completionTargets) {
            if (wakeups.has(target.agentId)) continue;
            heartbeat
              .wakeup(target.agentId, {
                source: "automation",
                triggerDetail: "system",
                reason: target.reason,
                payload: target.payload,
                requestedByActorType: actor.actorType,
                requestedByActorId: actor.actorId,
                contextSnapshot: {
                  taskId: target.taskId,
                  source: `task.${target.reason}`,
                  wakeReason: target.reason,
                },
              })
              .catch((err) =>
                logger.warn({ err, taskId: task.id, targetAgentId: target.agentId }, "failed to wake agent on task completion"),
              );
          }
        } catch (err) {
          logger.warn({ err, taskId: task.id }, "failed to get completion wake targets");
        }
      }
    })();

    res.json({ ...task, comment });
  });

  router.delete("/tasks/:id", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const attachments = await svc.listAttachments(id);

    const task = await svc.remove(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }

    for (const attachment of attachments) {
      try {
        await storage.deleteObject(attachment.companyId, attachment.objectKey);
      } catch (err) {
        logger.warn({ err, taskId: id, attachmentId: attachment.id }, "failed to delete attachment object during task delete");
      }
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: task.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.deleted",
      entityType: "task",
      entityId: task.id,
    });

    res.json(task);
  });

  router.post("/tasks/:id/checkout", validate(checkoutTaskSchema), async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);

    if (req.actor.type === "agent" && req.actor.agentId !== req.body.agentId) {
      res.status(403).json({ error: "Agent can only checkout as itself" });
      return;
    }

    const checkoutRunId = requireAgentRunId(req, res);
    if (req.actor.type === "agent" && !checkoutRunId) return;
    const updated = await svc.checkout(id, req.body.agentId, req.body.expectedStatuses, checkoutRunId);
    const actor = getActorInfo(req);

    await logActivity(db, {
      companyId: task.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.checked_out",
      entityType: "task",
      entityId: task.id,
      details: { agentId: req.body.agentId },
    });

    if (
      shouldWakeAssigneeOnCheckout({
        actorType: req.actor.type,
        actorAgentId: req.actor.type === "agent" ? req.actor.agentId ?? null : null,
        checkoutAgentId: req.body.agentId,
        checkoutRunId,
      })
    ) {
      void heartbeat
        .wakeup(req.body.agentId, {
          source: "assignment",
          triggerDetail: "system",
          reason: "task_checked_out",
          payload: { taskId: task.id, mutation: "checkout" },
          requestedByActorType: actor.actorType,
          requestedByActorId: actor.actorId,
          contextSnapshot: { taskId: task.id, source: "task.checkout" },
        })
        .catch((err) => logger.warn({ err, taskId: task.id }, "failed to wake assignee on task checkout"));
    }

    res.json(updated);
  });

  router.post("/tasks/:id/release", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    if (!(await assertAgentRunCheckoutOwnership(req, res, existing))) return;
    const actorRunId = requireAgentRunId(req, res);
    if (req.actor.type === "agent" && !actorRunId) return;

    const released = await svc.release(
      id,
      req.actor.type === "agent" ? req.actor.agentId : undefined,
      actorRunId,
    );
    if (!released) {
      res.status(404).json({ error: "Task not found" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: released.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.released",
      entityType: "task",
      entityId: released.id,
    });

    res.json(released);
  });

  router.get("/tasks/:id/comments", async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const comments = await svc.listComments(id);
    res.json(comments);
  });

  router.get("/tasks/:id/comments/:commentId", async (req, res) => {
    const id = req.params.id as string;
    const commentId = req.params.commentId as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const comment = await svc.getComment(commentId);
    if (!comment || comment.taskId !== id) {
      res.status(404).json({ error: "Comment not found" });
      return;
    }
    res.json(comment);
  });

  router.post("/tasks/:id/comments", validate(addTaskCommentSchema), async (req, res) => {
    const id = req.params.id as string;
    const task = await svc.getById(id);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    if (!(await assertAgentRunCheckoutOwnership(req, res, task))) return;

    const actor = getActorInfo(req);
    const reopenRequested = req.body.reopen === true;
    const interruptRequested = req.body.interrupt === true;
    const isClosed = task.status === "done" || task.status === "cancelled";
    let reopened = false;
    let reopenFromStatus: string | null = null;
    let interruptedRunId: string | null = null;
    let currentTask = task;

    if (reopenRequested && isClosed) {
      const reopenedTask = await svc.update(id, { status: "todo" });
      if (!reopenedTask) {
        res.status(404).json({ error: "Task not found" });
        return;
      }
      reopened = true;
      reopenFromStatus = task.status;
      currentTask = reopenedTask;

      await logActivity(db, {
        companyId: currentTask.companyId,
        actorType: actor.actorType,
        actorId: actor.actorId,
        agentId: actor.agentId,
        runId: actor.runId,
        action: "task.updated",
        entityType: "task",
        entityId: currentTask.id,
        details: {
          status: "todo",
          reopened: true,
          reopenedFrom: reopenFromStatus,
          source: "comment",
          identifier: currentTask.identifier,
        },
      });
    }

    if (interruptRequested) {
      if (req.actor.type !== "board") {
        res.status(403).json({ error: "Only board users can interrupt active runs from task comments" });
        return;
      }

      let runToInterrupt = currentTask.executionRunId
        ? await heartbeat.getRun(currentTask.executionRunId)
        : null;

      if (
        (!runToInterrupt || runToInterrupt.status !== "running") &&
        currentTask.assigneeAgentId
      ) {
        const activeRun = await heartbeat.getActiveRunForAgent(currentTask.assigneeAgentId);
        const activeTaskId =
          activeRun &&
            activeRun.contextSnapshot &&
            typeof activeRun.contextSnapshot === "object" &&
            typeof (activeRun.contextSnapshot as Record<string, unknown>).taskId === "string"
            ? ((activeRun.contextSnapshot as Record<string, unknown>).taskId as string)
            : null;
        if (activeRun && activeRun.status === "running" && activeTaskId === currentTask.id) {
          runToInterrupt = activeRun;
        }
      }

      if (runToInterrupt && runToInterrupt.status === "running") {
        const cancelled = await heartbeat.cancelRun(runToInterrupt.id);
        if (cancelled) {
          interruptedRunId = cancelled.id;
          await logActivity(db, {
            companyId: cancelled.companyId,
            actorType: actor.actorType,
            actorId: actor.actorId,
            agentId: actor.agentId,
            runId: actor.runId,
            action: "heartbeat.cancelled",
            entityType: "heartbeat_run",
            entityId: cancelled.id,
            details: { agentId: cancelled.agentId, source: "task_comment_interrupt", taskId: currentTask.id },
          });
        }
      }
    }

    const comment = await svc.addComment(id, req.body.body, {
      agentId: actor.agentId ?? undefined,
      userId: actor.actorType === "user" ? actor.actorId : undefined,
    });

    await logActivity(db, {
      companyId: currentTask.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.comment_added",
      entityType: "task",
      entityId: currentTask.id,
      details: {
        commentId: comment.id,
        bodySnippet: comment.body.slice(0, 120),
        identifier: currentTask.identifier,
        taskTitle: currentTask.title,
        ...(reopened ? { reopened: true, reopenedFrom: reopenFromStatus, source: "comment" } : {}),
        ...(interruptedRunId ? { interruptedRunId } : {}),
      },
    });

    // Merge all wakeups from this comment into one enqueue per agent to avoid duplicate runs.
    void (async () => {
      const wakeups = new Map<string, Parameters<typeof heartbeat.wakeup>[1]>();
      const assigneeId = currentTask.assigneeAgentId;
      const actorIsAgent = actor.actorType === "agent";
      const selfComment = actorIsAgent && actor.actorId === assigneeId;
      const skipWake = selfComment || isClosed;
      if (assigneeId && (reopened || !skipWake)) {
        if (reopened) {
          wakeups.set(assigneeId, {
            source: "automation",
            triggerDetail: "system",
            reason: "task_reopened_via_comment",
            payload: {
              taskId: currentTask.id,
              commentId: comment.id,
              reopenedFrom: reopenFromStatus,
              mutation: "comment",
              ...(interruptedRunId ? { interruptedRunId } : {}),
            },
            requestedByActorType: actor.actorType,
            requestedByActorId: actor.actorId,
            contextSnapshot: {
              taskId: currentTask.id,
              commentId: comment.id,
              source: "task.comment.reopen",
              wakeReason: "task_reopened_via_comment",
              reopenedFrom: reopenFromStatus,
              ...(interruptedRunId ? { interruptedRunId } : {}),
            },
          });
        } else {
          wakeups.set(assigneeId, {
            source: "automation",
            triggerDetail: "system",
            reason: "task_commented",
            payload: {
              taskId: currentTask.id,
              commentId: comment.id,
              mutation: "comment",
              ...(interruptedRunId ? { interruptedRunId } : {}),
            },
            requestedByActorType: actor.actorType,
            requestedByActorId: actor.actorId,
            contextSnapshot: {
              taskId: currentTask.id,
              commentId: comment.id,
              source: "task.comment",
              wakeReason: "task_commented",
              ...(interruptedRunId ? { interruptedRunId } : {}),
            },
          });
        }
      }

      let mentionedIds: string[] = [];
      try {
        mentionedIds = await svc.findMentionedAgents(task.companyId, req.body.body);
      } catch (err) {
        logger.warn({ err, taskId: id }, "failed to resolve @-mentions");
      }

      for (const mentionedId of mentionedIds) {
        if (wakeups.has(mentionedId)) continue;
        if (actorIsAgent && actor.actorId === mentionedId) continue;
        wakeups.set(mentionedId, {
          source: "automation",
          triggerDetail: "system",
          reason: "task_comment_mentioned",
          payload: { taskId: id, commentId: comment.id },
          requestedByActorType: actor.actorType,
          requestedByActorId: actor.actorId,
          contextSnapshot: {
            taskId: id,
            commentId: comment.id,
            wakeCommentId: comment.id,
            wakeReason: "task_comment_mentioned",
            source: "comment.mention",
          },
        });
      }

      for (const [agentId, wakeup] of wakeups.entries()) {
        heartbeat
          .wakeup(agentId, wakeup)
          .catch((err) => logger.warn({ err, taskId: currentTask.id, agentId }, "failed to wake agent on task comment"));
      }
    })();

    res.status(201).json(comment);
  });

  router.get("/tasks/:id/attachments", async (req, res) => {
    const taskId = req.params.id as string;
    const task = await svc.getById(taskId);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    assertCompanyAccess(req, task.companyId);
    const attachments = await svc.listAttachments(taskId);
    res.json(attachments.map(withContentPath));
  });

  router.post("/companies/:companyId/tasks/:taskId/attachments", async (req, res) => {
    const companyId = req.params.companyId as string;
    const taskId = req.params.taskId as string;
    assertCompanyAccess(req, companyId);
    const task = await svc.getById(taskId);
    if (!task) {
      res.status(404).json({ error: "Task not found" });
      return;
    }
    if (task.companyId !== companyId) {
      res.status(422).json({ error: "Task does not belong to company" });
      return;
    }

    try {
      await runSingleFileUpload(req, res);
    } catch (err) {
      if (err instanceof multer.MulterError) {
        if (err.code === "LIMIT_FILE_SIZE") {
          res.status(422).json({ error: `Attachment exceeds ${MAX_ATTACHMENT_BYTES} bytes` });
          return;
        }
        res.status(400).json({ error: err.message });
        return;
      }
      throw err;
    }

    const file = (req as Request & { file?: { mimetype: string; buffer: Buffer; originalname: string } }).file;
    if (!file) {
      res.status(400).json({ error: "Missing file field 'file'" });
      return;
    }
    const contentType = (file.mimetype || "").toLowerCase();
    if (!ALLOWED_ATTACHMENT_CONTENT_TYPES.has(contentType)) {
      res.status(422).json({ error: `Unsupported attachment type: ${contentType || "unknown"}` });
      return;
    }
    if (file.buffer.length <= 0) {
      res.status(422).json({ error: "Attachment is empty" });
      return;
    }

    const parsedMeta = createTaskAttachmentMetadataSchema.safeParse(req.body ?? {});
    if (!parsedMeta.success) {
      res.status(400).json({ error: "Invalid attachment metadata", details: parsedMeta.error.issues });
      return;
    }

    const actor = getActorInfo(req);
    const stored = await storage.putFile({
      companyId,
      namespace: `tasks/${taskId}`,
      originalFilename: file.originalname || null,
      contentType,
      body: file.buffer,
    });

    const attachment = await svc.createAttachment({
      taskId,
      taskCommentId: parsedMeta.data.taskCommentId ?? null,
      provider: stored.provider,
      objectKey: stored.objectKey,
      contentType: stored.contentType,
      byteSize: stored.byteSize,
      sha256: stored.sha256,
      originalFilename: stored.originalFilename,
      createdByAgentId: actor.agentId,
      createdByUserId: actor.actorType === "user" ? actor.actorId : null,
    });

    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.attachment_added",
      entityType: "task",
      entityId: taskId,
      details: {
        attachmentId: attachment.id,
        originalFilename: attachment.originalFilename,
        contentType: attachment.contentType,
        byteSize: attachment.byteSize,
      },
    });

    res.status(201).json(withContentPath(attachment));
  });

  router.get("/attachments/:attachmentId/content", async (req, res, next) => {
    const attachmentId = req.params.attachmentId as string;
    const attachment = await svc.getAttachmentById(attachmentId);
    if (!attachment) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    assertCompanyAccess(req, attachment.companyId);

    const object = await storage.getObject(attachment.companyId, attachment.objectKey);
    res.setHeader("Content-Type", attachment.contentType || object.contentType || "application/octet-stream");
    res.setHeader("Content-Length", String(attachment.byteSize || object.contentLength || 0));
    res.setHeader("Cache-Control", "private, max-age=60");
    const filename = attachment.originalFilename ?? "attachment";
    res.setHeader("Content-Disposition", `inline; filename=\"${filename.replaceAll("\"", "")}\"`);

    object.stream.on("error", (err) => {
      next(err);
    });
    object.stream.pipe(res);
  });

  router.delete("/attachments/:attachmentId", async (req, res) => {
    const attachmentId = req.params.attachmentId as string;
    const attachment = await svc.getAttachmentById(attachmentId);
    if (!attachment) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }
    assertCompanyAccess(req, attachment.companyId);

    try {
      await storage.deleteObject(attachment.companyId, attachment.objectKey);
    } catch (err) {
      logger.warn({ err, attachmentId }, "storage delete failed while removing attachment");
    }

    const removed = await svc.removeAttachment(attachmentId);
    if (!removed) {
      res.status(404).json({ error: "Attachment not found" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: removed.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      runId: actor.runId,
      action: "task.attachment_removed",
      entityType: "task",
      entityId: removed.taskId,
      details: {
        attachmentId: removed.id,
      },
    });

    res.json({ ok: true });
  });

  return router;
}

import { Router, type Request } from "express";
import type { Db } from "@arkvo/db";
import {
  createProjectSchema,
  createProjectWorkspaceSchema,
  isUuidLike,
  updateProjectSchema,
  updateProjectWorkspaceSchema,
} from "@arkvo/shared";
import fs from "node:fs/promises";
import path from "node:path";
import { validate } from "../middleware/validate.js";
import { projectService, skillService, logActivity } from "../services/index.js";
import { conflict } from "../errors.js";
import { assertCompanyAccess, getActorInfo } from "./authz.js";
import { resolveDefaultProjectWorkspaceDir } from "../home-paths.js";

export function projectRoutes(db: Db) {
  const router = Router();
  const svc = projectService(db);

  async function resolveCompanyIdForProjectReference(req: Request) {
    const companyIdQuery = req.query.companyId;
    const requestedCompanyId =
      typeof companyIdQuery === "string" && companyIdQuery.trim().length > 0
        ? companyIdQuery.trim()
        : null;
    if (requestedCompanyId) {
      assertCompanyAccess(req, requestedCompanyId);
      return requestedCompanyId;
    }
    if (req.actor.type === "agent" && req.actor.companyId) {
      return req.actor.companyId;
    }
    return null;
  }

  async function normalizeProjectReference(req: Request, rawId: string) {
    if (isUuidLike(rawId)) return rawId;
    const companyId = await resolveCompanyIdForProjectReference(req);
    if (!companyId) return rawId;
    const resolved = await svc.resolveByReference(companyId, rawId);
    if (resolved.ambiguous) {
      throw conflict("Project shortname is ambiguous in this company. Use the project ID.");
    }
    return resolved.project?.id ?? rawId;
  }

  router.param("id", async (req, _res, next, rawId) => {
    try {
      req.params.id = await normalizeProjectReference(req, rawId);
      next();
    } catch (err) {
      next(err);
    }
  });

  router.get("/companies/:companyId/projects", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const result = await svc.list(companyId);
    res.json(result);
  });

  router.get("/projects/:id", async (req, res) => {
    const id = req.params.id as string;
    const project = await svc.getById(id);
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, project.companyId);
    res.json(project);
  });

  router.post("/companies/:companyId/projects", validate(createProjectSchema), async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    type CreateProjectPayload = Parameters<typeof svc.create>[1] & {
      workspace?: Parameters<typeof svc.createWorkspace>[1];
    };

    const { workspace, ...projectData } = req.body as CreateProjectPayload;
    const project = await svc.create(companyId, projectData);
    let createdWorkspaceId: string | null = null;
    if (workspace) {
      const createdWorkspace = await svc.createWorkspace(project.id, workspace);
      if (!createdWorkspace) {
        await svc.remove(project.id);
        res.status(422).json({ error: "Invalid project workspace payload" });
        return;
      }
      createdWorkspaceId = createdWorkspace.id;
    } else {
      // Auto-create a default workspace so agents can work immediately
      const defaultCwd = resolveDefaultProjectWorkspaceDir(project.id);
      await fs.mkdir(defaultCwd, { recursive: true });
      const autoWorkspace = await svc.createWorkspace(project.id, {
        name: project.name,
        cwd: defaultCwd,
        isPrimary: true,
      });
      if (autoWorkspace) createdWorkspaceId = autoWorkspace.id;
    }
    const hydratedProject = await svc.getById(project.id);

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "project.created",
      entityType: "project",
      entityId: project.id,
      details: {
        name: project.name,
        workspaceId: createdWorkspaceId,
      },
    });
    res.status(201).json(hydratedProject ?? project);
  });

  router.patch("/projects/:id", validate(updateProjectSchema), async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const project = await svc.update(id, req.body);
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: project.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "project.updated",
      entityType: "project",
      entityId: project.id,
      details: req.body,
    });

    res.json(project);
  });

  router.get("/projects/:id/workspaces", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const workspaces = await svc.listWorkspaces(id);
    res.json(workspaces);
  });

  router.post("/projects/:id/workspaces", validate(createProjectWorkspaceSchema), async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const workspace = await svc.createWorkspace(id, req.body);
    if (!workspace) {
      res.status(422).json({ error: "Invalid project workspace payload" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: existing.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "project.workspace_created",
      entityType: "project",
      entityId: id,
      details: {
        workspaceId: workspace.id,
        name: workspace.name,
        cwd: workspace.cwd,
        isPrimary: workspace.isPrimary,
      },
    });

    res.status(201).json(workspace);
  });

  router.patch(
    "/projects/:id/workspaces/:workspaceId",
    validate(updateProjectWorkspaceSchema),
    async (req, res) => {
      const id = req.params.id as string;
      const workspaceId = req.params.workspaceId as string;
      const existing = await svc.getById(id);
      if (!existing) {
        res.status(404).json({ error: "Project not found" });
        return;
      }
      assertCompanyAccess(req, existing.companyId);
      const workspaceExists = (await svc.listWorkspaces(id)).some((workspace) => workspace.id === workspaceId);
      if (!workspaceExists) {
        res.status(404).json({ error: "Project workspace not found" });
        return;
      }
      const workspace = await svc.updateWorkspace(id, workspaceId, req.body);
      if (!workspace) {
        res.status(422).json({ error: "Invalid project workspace payload" });
        return;
      }

      const actor = getActorInfo(req);
      await logActivity(db, {
        companyId: existing.companyId,
        actorType: actor.actorType,
        actorId: actor.actorId,
        agentId: actor.agentId,
        action: "project.workspace_updated",
        entityType: "project",
        entityId: id,
        details: {
          workspaceId: workspace.id,
          changedKeys: Object.keys(req.body).sort(),
        },
      });

      res.json(workspace);
    },
  );

  router.delete("/projects/:id/workspaces/:workspaceId", async (req, res) => {
    const id = req.params.id as string;
    const workspaceId = req.params.workspaceId as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const workspace = await svc.removeWorkspace(id, workspaceId);
    if (!workspace) {
      res.status(404).json({ error: "Project workspace not found" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: existing.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "project.workspace_deleted",
      entityType: "project",
      entityId: id,
      details: {
        workspaceId: workspace.id,
        name: workspace.name,
      },
    });

    res.json(workspace);
  });

  // ── Project workspace files ────────────────────────────────────

  const FILE_LIST_MAX_DEPTH = 5;
  const FILE_CONTENT_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
  const TEXT_EXTENSIONS = new Set([
    ".md", ".txt", ".json", ".yaml", ".yml", ".toml", ".xml", ".csv",
    ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs",
    ".py", ".rb", ".go", ".rs", ".java", ".kt", ".swift", ".c", ".cpp", ".h",
    ".html", ".css", ".scss", ".less", ".svg",
    ".sh", ".bash", ".zsh", ".fish", ".bat", ".ps1",
    ".env", ".gitignore", ".dockerfile", ".sql",
    ".log", ".ini", ".cfg", ".conf",
  ]);

  async function isWithinRoot(root: string, target: string): Promise<boolean> {
    try {
      const realRoot = await fs.realpath(root);
      const realTarget = await fs.realpath(target);
      return realTarget === realRoot || realTarget.startsWith(realRoot + path.sep);
    } catch {
      // If realpath fails (file doesn't exist), fall back to path.resolve check
      const resolved = path.resolve(target);
      const resolvedRoot = path.resolve(root);
      return resolved === resolvedRoot || resolved.startsWith(resolvedRoot + path.sep);
    }
  }

  interface FileEntry {
    name: string;
    path: string;
    type: "file" | "directory";
    size?: number;
    modifiedAt?: string;
    children?: FileEntry[];
  }

  async function listDir(root: string, dir: string, depth: number): Promise<FileEntry[]> {
    if (depth <= 0) return [];
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }
    const results: FileEntry[] = [];
    // Sort: directories first, then files, alphabetically
    const sorted = entries
      .filter((e) => !e.name.startsWith(".") && e.name !== "node_modules" && e.name !== "__pycache__")
      .sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    for (const entry of sorted) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(root, fullPath).replace(/\\/g, "/");
      if (entry.isDirectory()) {
        const children = await listDir(root, fullPath, depth - 1);
        results.push({ name: entry.name, path: relativePath, type: "directory", children });
      } else if (entry.isFile()) {
        let stat;
        try { stat = await fs.stat(fullPath); } catch { continue; }
        results.push({
          name: entry.name,
          path: relativePath,
          type: "file",
          size: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        });
      }
    }
    return results;
  }

  router.get("/projects/:id/files", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) { res.status(404).json({ error: "Project not found" }); return; }
    assertCompanyAccess(req, existing.companyId);

    const workspace = existing.primaryWorkspace;
    if (!workspace?.cwd) {
      res.json({ root: null, files: [] });
      return;
    }

    const cwdExists = await fs.stat(workspace.cwd).then((s) => s.isDirectory()).catch(() => false);
    if (!cwdExists) {
      res.json({ root: workspace.cwd, files: [] });
      return;
    }

    const depthParam = parseInt(req.query.depth as string, 10);
    const depth = Number.isFinite(depthParam) ? Math.min(Math.max(depthParam, 1), FILE_LIST_MAX_DEPTH) : 3;
    const files = await listDir(workspace.cwd, workspace.cwd, depth);
    res.json({ root: workspace.cwd, files });
  });

  router.get("/projects/:id/files/content", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) { res.status(404).json({ error: "Project not found" }); return; }
    assertCompanyAccess(req, existing.companyId);

    const workspace = existing.primaryWorkspace;
    if (!workspace?.cwd) { res.status(404).json({ error: "No workspace configured" }); return; }

    const filePath = req.query.path as string;
    if (!filePath || typeof filePath !== "string") {
      res.status(400).json({ error: "Missing path query parameter" });
      return;
    }

    const fullPath = path.resolve(workspace.cwd, filePath);
    if (!(await isWithinRoot(workspace.cwd, fullPath))) {
      res.status(403).json({ error: "Path traversal denied" });
      return;
    }

    let stat;
    try { stat = await fs.stat(fullPath); } catch {
      res.status(404).json({ error: "File not found" });
      return;
    }
    if (!stat.isFile()) { res.status(400).json({ error: "Not a file" }); return; }
    if (stat.size > FILE_CONTENT_MAX_BYTES) {
      res.status(413).json({ error: "File too large", maxBytes: FILE_CONTENT_MAX_BYTES });
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const isText = TEXT_EXTENSIONS.has(ext) || ext === "";
    if (!isText) {
      res.status(415).json({ error: "Binary file type not supported for preview" });
      return;
    }

    const content = await fs.readFile(fullPath, "utf-8");
    res.json({
      path: filePath,
      name: path.basename(fullPath),
      ext,
      size: stat.size,
      modifiedAt: stat.mtime.toISOString(),
      content,
    });
  });

  // ── Project skills ──────────────────────────────────────────────

  const skillsSvc = skillService(db);

  router.get("/projects/:id/skills", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const projectSkillsList = await skillsSvc.listProjectSkills(id);
    res.json(projectSkillsList);
  });

  router.post("/projects/:id/skills/:skillId", async (req, res) => {
    const id = req.params.id as string;
    const skillId = req.params.skillId as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    await skillsSvc.assignProjectSkill(id, skillId, existing.companyId);
    res.status(201).json({ ok: true });
  });

  router.delete("/projects/:id/skills/:skillId", async (req, res) => {
    const id = req.params.id as string;
    const skillId = req.params.skillId as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    await skillsSvc.unassignProjectSkill(id, skillId);
    res.json({ ok: true });
  });

  router.delete("/projects/:id", async (req, res) => {
    const id = req.params.id as string;
    const existing = await svc.getById(id);
    if (!existing) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
    assertCompanyAccess(req, existing.companyId);
    const project = await svc.remove(id);
    if (!project) {
      res.status(404).json({ error: "Project not found" });
      return;
    }

    const actor = getActorInfo(req);
    await logActivity(db, {
      companyId: project.companyId,
      actorType: actor.actorType,
      actorId: actor.actorId,
      agentId: actor.agentId,
      action: "project.deleted",
      entityType: "project",
      entityId: project.id,
    });

    res.json(project);
  });

  return router;
}

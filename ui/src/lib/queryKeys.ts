export const queryKeys = {
  companies: {
    all: ["companies"] as const,
    detail: (id: string) => ["companies", id] as const,
    stats: ["companies", "stats"] as const,
  },
  agents: {
    list: (companyId: string) => ["agents", companyId] as const,
    detail: (id: string) => ["agents", "detail", id] as const,
    runtimeState: (id: string) => ["agents", "runtime-state", id] as const,
    taskSessions: (id: string) => ["agents", "task-sessions", id] as const,
    keys: (agentId: string) => ["agents", "keys", agentId] as const,
    configRevisions: (agentId: string) => ["agents", "config-revisions", agentId] as const,
    adapterModels: (companyId: string, adapterType: string) =>
      ["agents", companyId, "adapter-models", adapterType] as const,
  },
  tasks: {
    list: (companyId: string) => ["tasks", companyId] as const,
    listByStatus: (companyId: string, status: string) =>
      ["tasks", companyId, "status", status] as const,
    search: (companyId: string, q: string, projectId?: string) =>
      ["tasks", companyId, "search", q, projectId ?? "__all-projects__"] as const,
    listAssignedToMe: (companyId: string) => ["tasks", companyId, "assigned-to-me"] as const,
    listTouchedByMe: (companyId: string) => ["tasks", companyId, "touched-by-me"] as const,
    listUnreadTouchedByMe: (companyId: string) => ["tasks", companyId, "unread-touched-by-me"] as const,
    labels: (companyId: string) => ["tasks", companyId, "labels"] as const,
    listByProject: (companyId: string, projectId: string) =>
      ["tasks", companyId, "project", projectId] as const,
    detail: (id: string) => ["tasks", "detail", id] as const,
    comments: (taskId: string) => ["tasks", "comments", taskId] as const,
    attachments: (taskId: string) => ["tasks", "attachments", taskId] as const,
    activity: (taskId: string) => ["tasks", "activity", taskId] as const,
    runs: (taskId: string) => ["tasks", "runs", taskId] as const,
    approvals: (taskId: string) => ["tasks", "approvals", taskId] as const,
    dependencies: (taskId: string) => ["tasks", "dependencies", taskId] as const,
    liveRuns: (taskId: string) => ["tasks", "live-runs", taskId] as const,
    activeRun: (taskId: string) => ["tasks", "active-run", taskId] as const,
  },
  projects: {
    list: (companyId: string) => ["projects", companyId] as const,
    detail: (id: string) => ["projects", "detail", id] as const,
    files: (id: string, depth?: number) => ["projects", "files", id, depth ?? 3] as const,
    fileContent: (id: string, path: string) => ["projects", "file-content", id, path] as const,
  },
  goals: {
    list: (companyId: string) => ["goals", companyId] as const,
    detail: (id: string) => ["goals", "detail", id] as const,
  },
  approvals: {
    list: (companyId: string, status?: string) =>
      ["approvals", companyId, status] as const,
    detail: (approvalId: string) => ["approvals", "detail", approvalId] as const,
    comments: (approvalId: string) => ["approvals", "comments", approvalId] as const,
    tasks: (approvalId: string) => ["approvals", "tasks", approvalId] as const,
  },
  access: {
    joinRequests: (companyId: string, status: string = "pending_approval") =>
      ["access", "join-requests", companyId, status] as const,
    invite: (token: string) => ["access", "invite", token] as const,
  },
  auth: {
    session: ["auth", "session"] as const,
  },
  health: ["health"] as const,
  secrets: {
    list: (companyId: string) => ["secrets", companyId] as const,
    providers: (companyId: string) => ["secret-providers", companyId] as const,
  },
  dashboard: (companyId: string) => ["dashboard", companyId] as const,
  sidebarBadges: (companyId: string) => ["sidebar-badges", companyId] as const,
  activity: (companyId: string) => ["activity", companyId] as const,
  costs: Object.assign(
    (companyId: string, from?: string, to?: string) =>
      ["costs", companyId, from, to] as const,
    {
      summary: (companyId: string, from?: string, to?: string) =>
        ["costs", "summary", companyId, from, to] as const,
      byProject: (companyId: string, from?: string, to?: string) =>
        ["costs", "by-project", companyId, from, to] as const,
    },
  ),
  heartbeats: (companyId: string, agentId?: string) =>
    ["heartbeats", companyId, agentId] as const,
  liveRuns: (companyId: string) => ["live-runs", companyId] as const,
  runTasks: (runId: string) => ["run-tasks", runId] as const,
  org: (companyId: string) => ["org", companyId] as const,
  webhooks: {
    list: (companyId: string) => ["webhooks", companyId] as const,
    detail: (id: string) => ["webhooks", "detail", id] as const,
    deliveries: (webhookId: string) => ["webhooks", "deliveries", webhookId] as const,
  },
  skills: {
    list: (companyId: string) => ["skills", companyId] as const,
    catalog: (companyId: string) => ["skills", "catalog", companyId] as const,
    detail: (id: string) => ["skills", "detail", id] as const,
    agentSkills: (agentId: string) => ["skills", "agent", agentId] as const,
  },
  templates: {
    list: ["templates"] as const,
    listAll: ["templates", "all"] as const,
    detail: (id: string) => ["templates", "detail", id] as const,
  },
};

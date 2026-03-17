import type { Approval, Task, TaskAttachment, TaskComment, TaskLabel } from "@arkvo/shared";
import { api } from "./client";

export const tasksApi = {
  list: (
    companyId: string,
    filters?: {
      status?: string;
      projectId?: string;
      assigneeAgentId?: string;
      assigneeUserId?: string;
      touchedByUserId?: string;
      unreadForUserId?: string;
      labelId?: string;
      q?: string;
    },
  ) => {
    const params = new URLSearchParams();
    if (filters?.status) params.set("status", filters.status);
    if (filters?.projectId) params.set("projectId", filters.projectId);
    if (filters?.assigneeAgentId) params.set("assigneeAgentId", filters.assigneeAgentId);
    if (filters?.assigneeUserId) params.set("assigneeUserId", filters.assigneeUserId);
    if (filters?.touchedByUserId) params.set("touchedByUserId", filters.touchedByUserId);
    if (filters?.unreadForUserId) params.set("unreadForUserId", filters.unreadForUserId);
    if (filters?.labelId) params.set("labelId", filters.labelId);
    if (filters?.q) params.set("q", filters.q);
    const qs = params.toString();
    return api.get<Task[]>(`/companies/${companyId}/tasks${qs ? `?${qs}` : ""}`);
  },
  listLabels: (companyId: string) => api.get<TaskLabel[]>(`/companies/${companyId}/labels`),
  createLabel: (companyId: string, data: { name: string; color: string }) =>
    api.post<TaskLabel>(`/companies/${companyId}/labels`, data),
  deleteLabel: (id: string) => api.delete<TaskLabel>(`/labels/${id}`),
  get: (id: string) => api.get<Task>(`/tasks/${id}`),
  markRead: (id: string) => api.post<{ id: string; lastReadAt: Date }>(`/tasks/${id}/read`, {}),
  create: (companyId: string, data: Record<string, unknown>) =>
    api.post<Task>(`/companies/${companyId}/tasks`, data),
  update: (id: string, data: Record<string, unknown>) => api.patch<Task>(`/tasks/${id}`, data),
  remove: (id: string) => api.delete<Task>(`/tasks/${id}`),
  checkout: (id: string, agentId: string) =>
    api.post<Task>(`/tasks/${id}/checkout`, {
      agentId,
      expectedStatuses: ["todo", "backlog", "blocked"],
    }),
  release: (id: string) => api.post<Task>(`/tasks/${id}/release`, {}),
  listComments: (id: string) => api.get<TaskComment[]>(`/tasks/${id}/comments`),
  addComment: (id: string, body: string, reopen?: boolean, interrupt?: boolean) =>
    api.post<TaskComment>(
      `/tasks/${id}/comments`,
      {
        body,
        ...(reopen === undefined ? {} : { reopen }),
        ...(interrupt === undefined ? {} : { interrupt }),
      },
    ),
  listAttachments: (id: string) => api.get<TaskAttachment[]>(`/tasks/${id}/attachments`),
  uploadAttachment: (
    companyId: string,
    taskId: string,
    file: File,
    taskCommentId?: string | null,
  ) => {
    const form = new FormData();
    form.append("file", file);
    if (taskCommentId) {
      form.append("taskCommentId", taskCommentId);
    }
    return api.postForm<TaskAttachment>(`/companies/${companyId}/tasks/${taskId}/attachments`, form);
  },
  deleteAttachment: (id: string) => api.delete<{ ok: true }>(`/attachments/${id}`),
  listApprovals: (id: string) => api.get<Approval[]>(`/tasks/${id}/approvals`),
  linkApproval: (id: string, approvalId: string) =>
    api.post<Approval[]>(`/tasks/${id}/approvals`, { approvalId }),
  unlinkApproval: (id: string, approvalId: string) =>
    api.delete<{ ok: true }>(`/tasks/${id}/approvals/${approvalId}`),
  listDependencies: (id: string) =>
    api.get<TaskDependencyRow[]>(`/tasks/${id}/dependencies`),
  listDependents: (id: string) =>
    api.get<TaskDependentRow[]>(`/tasks/${id}/dependents`),
  addDependency: (id: string, blockedByTaskId: string) =>
    api.post<{ taskId: string; blockedByTaskId: string }>(`/tasks/${id}/dependencies`, { blockedByTaskId }),
  removeDependency: (id: string, blockedByTaskId: string) =>
    api.delete<{ ok: true }>(`/tasks/${id}/dependencies/${blockedByTaskId}`),
};

export interface TaskDependencyRow {
  blockedByTaskId: string;
  identifier: string | null;
  title: string;
  status: string;
}

export interface TaskDependentRow {
  taskId: string;
  identifier: string | null;
  title: string;
  status: string;
}

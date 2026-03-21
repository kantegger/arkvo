import type { ActivityEvent } from "@arkvo/shared";
import { api } from "./client";

export interface RunForTask {
  runId: string;
  status: string;
  agentId: string;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  invocationSource: string;
  usageJson: Record<string, unknown> | null;
  resultJson: Record<string, unknown> | null;
}

export interface TaskForRun {
  taskId: string;
  identifier: string | null;
  title: string;
  status: string;
  priority: string;
}

export const activityApi = {
  list: (companyId: string) => api.get<ActivityEvent[]>(`/companies/${companyId}/activity`),
  forTask: (taskId: string) => api.get<ActivityEvent[]>(`/tasks/${taskId}/activity`),
  runsForTask: (taskId: string) => api.get<RunForTask[]>(`/tasks/${taskId}/runs`),
  tasksForRun: (runId: string) => api.get<TaskForRun[]>(`/heartbeat-runs/${runId}/tasks`),
};

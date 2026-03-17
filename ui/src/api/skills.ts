import type { Skill, SkillSummary, SkillWithAgents, CatalogSkill } from "@arkvo/shared";
import { api } from "./client";

export const skillsApi = {
  list: (companyId: string) => api.get<SkillWithAgents[]>(`/companies/${companyId}/skills`),
  catalog: (companyId: string) => api.get<CatalogSkill[]>(`/companies/${companyId}/skills/catalog`),
  get: (id: string) => api.get<Skill>(`/skills/${id}`),
  create: (companyId: string, data: {
    name: string;
    slug: string;
    description?: string | null;
    content: string;
    enabled?: boolean;
  }) => api.post<Skill>(`/companies/${companyId}/skills`, data),
  update: (id: string, data: {
    name?: string;
    slug?: string;
    description?: string | null;
    content?: string;
    enabled?: boolean;
  }) => api.patch<Skill>(`/skills/${id}`, data),
  remove: (id: string) => api.delete<{ ok: true }>(`/skills/${id}`),

  // Agent skill assignments
  listAgentSkills: (agentId: string) => api.get<SkillSummary[]>(`/agents/${agentId}/skills`),
  assignSkill: (agentId: string, skillId: string) =>
    api.post<{ ok: true }>(`/agents/${agentId}/skills`, { skillId }),
  unassignSkill: (agentId: string, skillId: string) =>
    api.delete<{ ok: true }>(`/agents/${agentId}/skills/${skillId}`),
};

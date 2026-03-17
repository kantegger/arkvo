import type {
  CompanyTemplate,
  CompanyTemplateSummary,
  TemplateInstantiateResult,
} from "@arkvo/shared";
import { api } from "./client";

export const templatesApi = {
  list: () => api.get<CompanyTemplateSummary[]>("/templates"),
  listAll: () => api.get<CompanyTemplateSummary[]>("/templates/all"),
  get: (id: string) => api.get<CompanyTemplate>(`/templates/${id}`),
  create: (data: {
    slug: string;
    name: string;
    description?: string | null;
    icon?: string | null;
    category?: string | null;
    version?: string;
    blueprint: Record<string, unknown>;
    enabled?: boolean;
  }) => api.post<CompanyTemplate>("/templates", data),
  update: (id: string, data: Record<string, unknown>) =>
    api.patch<CompanyTemplate>(`/templates/${id}`, data),
  remove: (id: string) => api.delete<{ ok: true }>(`/templates/${id}`),
  instantiate: (
    templateId: string,
    opts: {
      mode: "create" | "overwrite" | "merge";
      companyName?: string;
      companyId?: string;
      locale?: string;
      selectedGoalRefs?: string[];
    },
  ) =>
    api.post<TemplateInstantiateResult>(`/templates/${templateId}/instantiate`, opts),
  bootstrap: (
    templateSlug: string,
    opts: {
      mode: "create" | "overwrite" | "merge";
      companyName?: string;
      companyId?: string;
      locale?: string;
    },
  ) =>
    api.post<TemplateInstantiateResult>(`/bootstrap/${templateSlug}`, opts),
  import: (templates: Record<string, unknown> | Record<string, unknown>[]) =>
    api.post<{ imported: number; results: Array<{ slug: string; id: string; action: string }> }>(
      "/templates/import",
      templates,
    ),
};

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { SkillSummary } from "@arkvo/shared";
import { Link } from "@/lib/router";
import { skillsApi } from "../api/skills";
import { useCompany } from "../context/CompanyContext";
import { queryKeys } from "../lib/queryKeys";
import { cn } from "../lib/utils";
import { Button } from "@/components/ui/button";
import { Sparkles, Plus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export function AgentSkills({ agentId }: { agentId: string }) {
  const { t } = useTranslation();
  const { selectedCompanyId } = useCompany();
  const queryClient = useQueryClient();
  const companyId = selectedCompanyId ?? "";
  const [addOpen, setAddOpen] = useState(false);
  const [search, setSearch] = useState("");

  const { data: agentSkills } = useQuery({
    queryKey: queryKeys.skills.agentSkills(agentId),
    queryFn: () => skillsApi.listAgentSkills(agentId),
  });

  const { data: allSkills } = useQuery({
    queryKey: queryKeys.skills.list(companyId),
    queryFn: () => skillsApi.list(companyId),
    enabled: !!companyId && addOpen,
  });

  const assignedIds = new Set((agentSkills ?? []).map((s) => s.id));

  const assign = useMutation({
    mutationFn: (skillId: string) => skillsApi.assignSkill(agentId, skillId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.skills.agentSkills(agentId) });
    },
  });

  const unassign = useMutation({
    mutationFn: (skillId: string) => skillsApi.unassignSkill(agentId, skillId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.skills.agentSkills(agentId) });
    },
  });

  const available = (allSkills ?? []).filter((s) => !assignedIds.has(s.id) && s.enabled);
  const filtered = search.trim()
    ? available.filter(
        (s) =>
          s.name.toLowerCase().includes(search.toLowerCase()) ||
          s.slug.toLowerCase().includes(search.toLowerCase()),
      )
    : available;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5" />
          {t("agents.skills")}
        </h3>
        <Popover open={addOpen} onOpenChange={(open) => { setAddOpen(open); if (!open) setSearch(""); }}>
          <PopoverTrigger asChild>
            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs">
              <Plus className="mr-1 h-3 w-3" />
              {t("agents.add")}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-64 p-0" align="end">
            <input
              className="w-full px-3 py-2 text-xs bg-transparent outline-none border-b border-border placeholder:text-muted-foreground/50"
              placeholder={t("agents.searchSkills")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoFocus
            />
            <div className="max-h-48 overflow-y-auto p-1">
              {filtered.length === 0 && (
                <div className="px-2 py-3 text-xs text-muted-foreground text-center">
                  {available.length === 0 ? t("agents.allSkillsAssigned") : t("agents.noSkillsMatch")}
                </div>
              )}
              {filtered.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="flex items-center gap-2 w-full px-2 py-1.5 text-xs rounded hover:bg-accent/50 text-left"
                  onClick={() => {
                    assign.mutate(s.id);
                    setAddOpen(false);
                  }}
                >
                  <span className="font-medium">{s.name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">{s.slug}</span>
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {(!agentSkills || agentSkills.length === 0) && (
        <p className="text-sm text-muted-foreground">
          {t("agents.noSkillsAssigned")}
        </p>
      )}

      {agentSkills && agentSkills.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {agentSkills.map((s) => (
            <span
              key={s.id}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                s.enabled
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : "border-border text-muted-foreground",
              )}
            >
              <Link
                to={`/company/skills?expand=${s.id}`}
                className="hover:underline"
              >
                {s.name}
              </Link>
              <button
                type="button"
                className="ml-0.5 p-0.5 rounded-full hover:bg-destructive/20 hover:text-destructive transition-colors"
                onClick={() => unassign.mutate(s.id)}
                title={t("agents.removeSkill")}
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

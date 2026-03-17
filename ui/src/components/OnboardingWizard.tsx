import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import i18n, { supportedLanguages } from "../lib/i18n";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdapterEnvironmentTestResult } from "@arkvo/shared";
import { useDialog } from "../context/DialogContext";
import { useCompany } from "../context/CompanyContext";
import { companiesApi } from "../api/companies";
import { goalsApi } from "../api/goals";
import { agentsApi } from "../api/agents";
import { tasksApi } from "../api/tasks";
import { projectsApi } from "../api/projects";
import { templatesApi } from "../api/templates";
import { queryKeys } from "../lib/queryKeys";
import type { CompanyTemplateSummary } from "@arkvo/shared";
import { Dialog, DialogPortal } from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { cn } from "../lib/utils";
import { extractModelName, extractProviderIdWithFallback } from "../lib/model-utils";
import { getUIAdapter } from "../adapters";
import { defaultCreateValues } from "./agent-config-defaults";
import {
  DEFAULT_CODEX_LOCAL_BYPASS_APPROVALS_AND_SANDBOX,
  DEFAULT_CODEX_LOCAL_MODEL
} from "@arkvo/adapter-codex-local";
import { DEFAULT_CURSOR_LOCAL_MODEL } from "@arkvo/adapter-cursor-local";
import { AsciiArtAnimation } from "./AsciiArtAnimation";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { ChoosePathButton, sanitizePath } from "./PathInstructionsModal";
import { HintIcon } from "./agent-config-primitives";
import { OpenCodeLogoIcon } from "./OpenCodeLogoIcon";
import {
  Building2,
  Bot,
  Code,
  ListTodo,
  Rocket,
  ArrowLeft,
  ArrowRight,
  Terminal,
  Sparkles,
  MousePointer2,
  Check,
  Loader2,
  FolderOpen,
  ChevronDown,
  X,
  LayoutTemplate,
  PenTool,
  Headphones,
  Lightbulb,
  Globe,
  Users,
} from "lucide-react";

type Step = 0 | 1 | 2 | 3 | 4;
type AdapterType =
  | "claude_local"
  | "codex_local"
  | "opencode_local"
  | "pi_local"
  | "cursor"
  | "process"
  | "http"
  | "openclaw_gateway";

const DEFAULT_TASK_DESCRIPTION = `Setup yourself as the CEO. Use the ceo persona found here: [https://github.com/kantegger/arkvo/blob/opensource/blueprints/default/ceo/AGENTS.md](https://github.com/kantegger/arkvo/blob/opensource/blueprints/default/ceo/AGENTS.md)

Ensure you have a folder agents/ceo and then download this AGENTS.md as well as the sibling HEARTBEAT.md, SOUL.md, and TOOLS.md. and set that AGENTS.md as the path to your agents instruction file

And after you've finished that, hire yourself a Founding Engineer agent`;

export function OnboardingWizard() {
  const { t } = useTranslation();
  const { onboardingOpen, onboardingOptions, closeOnboarding } = useDialog();
  const { selectedCompanyId, companies, setSelectedCompanyId } = useCompany();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const initialStep = onboardingOptions.initialStep ?? 0;
  const existingCompanyId = onboardingOptions.companyId;

  const [step, setStep] = useState<Step>(initialStep);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modelOpen, setModelOpen] = useState(false);
  const [modelSearch, setModelSearch] = useState("");

  // Template selection
  const [selectedTemplateId, setSelectedTemplateId] = useState<string | null>(null);
  const [selectedGoalRefs, setSelectedGoalRefs] = useState<Set<string>>(new Set());
  const [templateResult, setTemplateResult] = useState<{
    companyId: string;
    agentsCreated: number;
    goalsCreated: number;
    projectsCreated: number;
  } | null>(null);

  // Step 1
  const [companyName, setCompanyName] = useState("");
  const [companyGoal, setCompanyGoal] = useState("");

  // Step 2
  const [agentName, setAgentName] = useState("CEO");
  const [adapterType, setAdapterType] = useState<AdapterType>("claude_local");
  const [cwd, setCwd] = useState("");
  const [model, setModel] = useState("");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [url, setUrl] = useState("");
  const [adapterEnvResult, setAdapterEnvResult] =
    useState<AdapterEnvironmentTestResult | null>(null);
  const [adapterEnvError, setAdapterEnvError] = useState<string | null>(null);
  const [adapterEnvLoading, setAdapterEnvLoading] = useState(false);
  const [forceUnsetAnthropicApiKey, setForceUnsetAnthropicApiKey] =
    useState(false);
  const [unsetAnthropicLoading, setUnsetAnthropicLoading] = useState(false);

  // Step 3
  const [taskTitle, setTaskTitle] = useState("Create your CEO HEARTBEAT.md");
  const [taskDescription, setTaskDescription] = useState(
    DEFAULT_TASK_DESCRIPTION
  );

  // Auto-grow textarea for task description
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const autoResizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = el.scrollHeight + "px";
  }, []);

  // Created entity IDs — pre-populate from existing company when skipping step 1
  const [createdCompanyId, setCreatedCompanyId] = useState<string | null>(
    existingCompanyId ?? null
  );
  const [createdCompanyPrefix, setCreatedCompanyPrefix] = useState<
    string | null
  >(null);
  const [createdAgentId, setCreatedAgentId] = useState<string | null>(null);
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);
  const [createdTaskRef, setCreatedTaskRef] = useState<string | null>(null);

  // Sync step and company when onboarding opens with options.
  // Keep this independent from company-list refreshes so Step 1 completion
  // doesn't get reset after creating a company.
  useEffect(() => {
    if (!onboardingOpen) return;
    const cId = onboardingOptions.companyId ?? null;
    setStep(onboardingOptions.initialStep ?? 0);
    setCreatedCompanyId(cId);
    setCreatedCompanyPrefix(null);
  }, [
    onboardingOpen,
    onboardingOptions.companyId,
    onboardingOptions.initialStep
  ]);

  // Backfill task prefix for an existing company once companies are loaded.
  useEffect(() => {
    if (!onboardingOpen || !createdCompanyId || createdCompanyPrefix) return;
    const company = companies.find((c) => c.id === createdCompanyId);
    if (company) setCreatedCompanyPrefix(company.taskPrefix);
  }, [onboardingOpen, createdCompanyId, createdCompanyPrefix, companies]);

  // Resize textarea when step 3 is shown or description changes
  useEffect(() => {
    if (step === 3) autoResizeTextarea();
  }, [step, taskDescription, autoResizeTextarea]);

  const { data: templateList } = useQuery({
    queryKey: ["templates", "list"],
    queryFn: () => templatesApi.list(),
    enabled: onboardingOpen && !existingCompanyId,
    staleTime: 5 * 60_000,
  });

  /** Resolve a localized name/description from template locale data. */
  const tplLocale = useCallback(
    (tpl: CompanyTemplateSummary, kind: "goals" | "projects", refKey: string, field: "name" | "description") => {
      const lang = i18n.language; // e.g. "zh-CN"
      return tpl.locales?.[lang]?.[kind]?.[refKey]?.[field];
    },
    [],
  );

  const {
    data: adapterModels,
    error: adapterModelsError,
    isLoading: adapterModelsLoading,
    isFetching: adapterModelsFetching,
  } = useQuery({
    queryKey:
      createdCompanyId
        ? queryKeys.agents.adapterModels(createdCompanyId, adapterType)
        : ["agents", "none", "adapter-models", adapterType],
    queryFn: () => agentsApi.adapterModels(createdCompanyId!, adapterType),
    enabled: Boolean(createdCompanyId) && onboardingOpen && step === 2
  });
  const isLocalAdapter =
    adapterType === "claude_local" || adapterType === "codex_local" || adapterType === "opencode_local" || adapterType === "cursor";
  const effectiveAdapterCommand =
    command.trim() ||
    (adapterType === "codex_local"
      ? "codex"
      : adapterType === "cursor"
        ? "agent"
        : adapterType === "opencode_local"
          ? "opencode"
          : "claude");

  useEffect(() => {
    if (step !== 2) return;
    setAdapterEnvResult(null);
    setAdapterEnvError(null);
  }, [step, adapterType, cwd, model, command, args, url]);

  const selectedModel = (adapterModels ?? []).find((m) => m.id === model);
  const hasAnthropicApiKeyOverrideCheck =
    adapterEnvResult?.checks.some(
      (check) =>
        check.code === "claude_anthropic_api_key_overrides_subscription"
    ) ?? false;
  const shouldSuggestUnsetAnthropicApiKey =
    adapterType === "claude_local" &&
    adapterEnvResult?.status === "fail" &&
    hasAnthropicApiKeyOverrideCheck;
  const filteredModels = useMemo(() => {
    const query = modelSearch.trim().toLowerCase();
    return (adapterModels ?? []).filter((entry) => {
      if (!query) return true;
      const provider = extractProviderIdWithFallback(entry.id, "");
      return (
        entry.id.toLowerCase().includes(query) ||
        entry.label.toLowerCase().includes(query) ||
        provider.toLowerCase().includes(query)
      );
    });
  }, [adapterModels, modelSearch]);
  const groupedModels = useMemo(() => {
    if (adapterType !== "opencode_local") {
      return [
        {
          provider: "models",
          entries: [...filteredModels].sort((a, b) => a.id.localeCompare(b.id)),
        },
      ];
    }
    const groups = new Map<string, Array<{ id: string; label: string }>>();
    for (const entry of filteredModels) {
      const provider = extractProviderIdWithFallback(entry.id);
      const bucket = groups.get(provider) ?? [];
      bucket.push(entry);
      groups.set(provider, bucket);
    }
    return Array.from(groups.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([provider, entries]) => ({
        provider,
        entries: [...entries].sort((a, b) => a.id.localeCompare(b.id)),
      }));
  }, [filteredModels, adapterType]);

  function reset() {
    setStep(1);
    setLoading(false);
    setError(null);
    setSelectedTemplateId(null);
    setSelectedGoalRefs(new Set());
    setTemplateResult(null);
    setCompanyName("");
    setCompanyGoal("");
    setAgentName("CEO");
    setAdapterType("claude_local");
    setCwd("");
    setModel("");
    setCommand("");
    setArgs("");
    setUrl("");
    setAdapterEnvResult(null);
    setAdapterEnvError(null);
    setAdapterEnvLoading(false);
    setForceUnsetAnthropicApiKey(false);
    setUnsetAnthropicLoading(false);
    setTaskTitle("Create your CEO HEARTBEAT.md");
    setTaskDescription(DEFAULT_TASK_DESCRIPTION);
    setCreatedCompanyId(null);
    setCreatedCompanyPrefix(null);
    setCreatedAgentId(null);
    setCreatedTaskRef(null);
  }

  function handleClose() {
    reset();
    closeOnboarding();
  }

  function buildAdapterConfig(): Record<string, unknown> {
    const adapter = getUIAdapter(adapterType);
    const config = adapter.buildAdapterConfig({
      ...defaultCreateValues,
      adapterType,
      cwd,
      model:
        adapterType === "codex_local"
          ? model || DEFAULT_CODEX_LOCAL_MODEL
          : adapterType === "cursor"
            ? model || DEFAULT_CURSOR_LOCAL_MODEL
          : model,
      command,
      args,
      url,
      dangerouslySkipPermissions: adapterType === "claude_local",
      dangerouslyBypassSandbox:
        adapterType === "codex_local"
          ? DEFAULT_CODEX_LOCAL_BYPASS_APPROVALS_AND_SANDBOX
          : defaultCreateValues.dangerouslyBypassSandbox
    });
    if (adapterType === "claude_local" && forceUnsetAnthropicApiKey) {
      const env =
        typeof config.env === "object" &&
        config.env !== null &&
        !Array.isArray(config.env)
          ? { ...(config.env as Record<string, unknown>) }
          : {};
      env.ANTHROPIC_API_KEY = { type: "plain", value: "" };
      config.env = env;
    }
    return config;
  }

  async function runAdapterEnvironmentTest(
    adapterConfigOverride?: Record<string, unknown>
  ): Promise<AdapterEnvironmentTestResult | null> {
    if (!createdCompanyId) {
      setAdapterEnvError(
        t("onboarding.step2.createCompanyFirst")
      );
      return null;
    }
    setAdapterEnvLoading(true);
    setAdapterEnvError(null);
    try {
      const result = await agentsApi.testEnvironment(
        createdCompanyId,
        adapterType,
        {
          adapterConfig: adapterConfigOverride ?? buildAdapterConfig()
        }
      );
      setAdapterEnvResult(result);
      return result;
    } catch (err) {
      setAdapterEnvError(
        err instanceof Error ? err.message : t("onboarding.step2.envTestFailed")
      );
      return null;
    } finally {
      setAdapterEnvLoading(false);
    }
  }

  async function handleStep1Next() {
    setLoading(true);
    setError(null);
    try {
      // Template path: instantiate template (creates company + agents + skills + projects)
      if (selectedTemplateId) {
        const locale = i18n.language !== "en" ? i18n.language : undefined;
        const result = await templatesApi.instantiate(selectedTemplateId, {
          mode: "create",
          companyName: companyName.trim(),
          locale,
          selectedGoalRefs: [...selectedGoalRefs],
        });
        setCreatedCompanyId(result.companyId);
        setSelectedCompanyId(result.companyId);
        setTemplateResult({
          companyId: result.companyId,
          agentsCreated: result.agentsCreated,
          goalsCreated: result.goalsCreated,
          projectsCreated: result.projectsCreated,
        });
        // Fetch the newly created company to get its taskPrefix before navigating
        const newCompany = await companiesApi.get(result.companyId);
        setCreatedCompanyPrefix(newCompany.taskPrefix);
        queryClient.invalidateQueries({ queryKey: queryKeys.companies.all });
        // Skip steps 2-3 — template already created everything
        setStep(4);
        return;
      }

      // Custom path: create company manually
      const company = await companiesApi.create({ name: companyName.trim() });
      setCreatedCompanyId(company.id);
      setCreatedCompanyPrefix(company.taskPrefix);
      setSelectedCompanyId(company.id);
      queryClient.invalidateQueries({ queryKey: queryKeys.companies.all });

      if (companyGoal.trim()) {
        await goalsApi.create(company.id, {
          title: companyGoal.trim(),
          level: "company",
          status: "active"
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.goals.list(company.id)
        });
      }

      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("onboarding.errors.createCompany"));
    } finally {
      setLoading(false);
    }
  }

  async function handleStep2Next() {
    if (!createdCompanyId) return;
    setLoading(true);
    setError(null);
    try {
      if (adapterType === "opencode_local") {
        const selectedModelId = model.trim();
        if (!selectedModelId) {
          setError(t("onboarding.step2.openCodeModelRequired"));
          return;
        }
        if (adapterModelsError) {
          setError(
            adapterModelsError instanceof Error
              ? adapterModelsError.message
              : t("onboarding.step2.openCodeModelsFailed"),
          );
          return;
        }
        if (adapterModelsLoading || adapterModelsFetching) {
          setError(t("onboarding.step2.openCodeModelsLoading"));
          return;
        }
        const discoveredModels = adapterModels ?? [];
        if (!discoveredModels.some((entry) => entry.id === selectedModelId)) {
          setError(
            discoveredModels.length === 0
              ? t("onboarding.step2.openCodeNoModels")
              : t("onboarding.step2.openCodeModelUnavailable", { model: selectedModelId }),
          );
          return;
        }
      }

      if (isLocalAdapter) {
        const result = adapterEnvResult ?? (await runAdapterEnvironmentTest());
        if (!result) return;
      }

      const agent = await agentsApi.create(createdCompanyId, {
        name: agentName.trim(),
        role: "ceo",
        adapterType,
        adapterConfig: buildAdapterConfig(),
        runtimeConfig: {
          heartbeat: {
            enabled: true,
            intervalSec: 3600,
            wakeOnDemand: true,
            cooldownSec: 10,
            maxConcurrentRuns: 1
          }
        }
      });
      setCreatedAgentId(agent.id);
      queryClient.invalidateQueries({
        queryKey: queryKeys.agents.list(createdCompanyId)
      });

      // Create a default project so Step 3 task creation can succeed
      const project = await projectsApi.create(createdCompanyId, {
        name: t("onboarding.defaultProjectName", { defaultValue: "General" }),
      });
      setCreatedProjectId(project.id);
      queryClient.invalidateQueries({
        queryKey: queryKeys.projects.list(createdCompanyId)
      });

      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("onboarding.errors.createAgent"));
    } finally {
      setLoading(false);
    }
  }

  async function handleUnsetAnthropicApiKey() {
    if (!createdCompanyId || unsetAnthropicLoading) return;
    setUnsetAnthropicLoading(true);
    setError(null);
    setAdapterEnvError(null);
    setForceUnsetAnthropicApiKey(true);

    const configWithUnset = (() => {
      const config = buildAdapterConfig();
      const env =
        typeof config.env === "object" &&
        config.env !== null &&
        !Array.isArray(config.env)
          ? { ...(config.env as Record<string, unknown>) }
          : {};
      env.ANTHROPIC_API_KEY = { type: "plain", value: "" };
      config.env = env;
      return config;
    })();

    try {
      if (createdAgentId) {
        await agentsApi.update(
          createdAgentId,
          { adapterConfig: configWithUnset },
          createdCompanyId
        );
        queryClient.invalidateQueries({
          queryKey: queryKeys.agents.list(createdCompanyId)
        });
      }

      const result = await runAdapterEnvironmentTest(configWithUnset);
      if (result?.status === "fail") {
        setError(
          t("onboarding.step2.retriedStillFailing")
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t("onboarding.step2.unsetFailed")
      );
    } finally {
      setUnsetAnthropicLoading(false);
    }
  }

  async function handleStep3Next() {
    if (!createdCompanyId || !createdAgentId) return;
    setLoading(true);
    setError(null);
    try {
      const task = await tasksApi.create(createdCompanyId, {
        title: taskTitle.trim(),
        ...(taskDescription.trim()
          ? { description: taskDescription.trim() }
          : {}),
        projectId: createdProjectId,
        assigneeAgentId: createdAgentId,
        status: "todo"
      });
      setCreatedTaskRef(task.identifier ?? task.id);
      queryClient.invalidateQueries({
        queryKey: queryKeys.tasks.list(createdCompanyId)
      });
      setStep(4);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("onboarding.errors.createTask"));
    } finally {
      setLoading(false);
    }
  }

  async function handleLaunch() {
    // Auto-run: trigger the first agent's heartbeat so work starts immediately
    const companyId = createdCompanyId ?? templateResult?.companyId;
    if (companyId) {
      try {
        const agentList = await agentsApi.list(companyId);
        // Pick the intended head: the custom-path agent, or the template's root agent
        // Priority: createdAgentId > canCreateAgents flag > ceo role > no reportsTo > first
        const headAgent = (createdAgentId
          ? agentList.find((a) => a.id === createdAgentId)
          : null
        )
          ?? agentList.find((a) => a.permissions.canCreateAgents)
          ?? agentList.find((a) => a.role === "ceo")
          ?? agentList.find((a) => !a.reportsTo)
          ?? agentList[0];
        if (headAgent) {
          await agentsApi.wakeup(
            headAgent.id,
            { source: "on_demand", triggerDetail: "manual", reason: "onboarding_launch" },
            companyId,
          );
        }
      } catch {
        // Non-critical — the user can trigger manually from the dashboard
      }
    }
    handleSkip();
  }

  function handleSkip() {
    const prefix = createdCompanyPrefix;
    reset();
    closeOnboarding();
    if (prefix) {
      navigate(`/${prefix}/dashboard`);
      return;
    }
    navigate("/dashboard");
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      if (step === 1 && companyName.trim()) handleStep1Next();
      else if (step === 2 && agentName.trim()) handleStep2Next();
      else if (step === 3 && taskTitle.trim()) handleStep3Next();
      else if (step === 4) void handleLaunch();
    }
  }

  if (!onboardingOpen) return null;

  return (
    <Dialog
      open={onboardingOpen}
      onOpenChange={(open) => {
        if (!open) handleClose();
      }}
    >
      <DialogPortal>
        {/* Plain div instead of DialogOverlay — Radix's overlay wraps in
            RemoveScroll which blocks wheel events on our custom (non-DialogContent)
            scroll container. A plain div preserves the background without scroll-locking. */}
        <div className="fixed inset-0 z-50 bg-background" />
        <div className="fixed inset-0 z-50 flex" onKeyDown={handleKeyDown}>
          {/* Close button + language switcher */}
          <button
            onClick={handleClose}
            className="absolute top-4 left-4 z-10 rounded-sm p-1.5 text-muted-foreground/60 hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
            <span className="sr-only">{t("common.close")}</span>
          </button>
          {step > 0 && <LanguageSwitcher className="absolute top-4 right-4 z-10" />}

          {/* Left half — form */}
          <div className="w-full md:w-1/2 flex flex-col overflow-y-auto">
            <div className="w-full max-w-md mx-auto my-auto px-8 py-12 shrink-0">
              {/* Progress indicators — hidden on language step */}
              {step > 0 && (() => {
                // Template path: step 1 → step 4, so show as 2-step flow
                const isTemplatePath = templateResult !== null;
                const totalSteps = isTemplatePath ? 2 : 4;
                const displayStep = isTemplatePath ? (step === 4 ? 2 : 1) : step;
                const stepDots = isTemplatePath ? [1, 4] : [1, 2, 3, 4];
                return (
                  <div className="flex items-center gap-2 mb-8">
                    <Sparkles className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">{t("onboarding.getStarted")}</span>
                    <span className="text-sm text-muted-foreground/60">
                      {t("onboarding.stepOf", { step: displayStep, total: totalSteps })}
                    </span>
                    <div className="flex items-center gap-1.5 ml-auto">
                      {stepDots.map((s) => (
                        <div
                          key={s}
                          className={cn(
                            "h-1.5 w-6 rounded-full transition-colors",
                            s < step
                              ? "bg-green-500"
                              : s === step
                                ? "bg-foreground"
                                : "bg-muted"
                          )}
                        />
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Step content */}
              {step === 0 && (
                <div className="space-y-5">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="bg-muted/50 p-2">
                      <Globe className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div>
                      <h3 className="font-medium">Choose your language</h3>
                      <p className="text-xs text-muted-foreground">选择您的语言</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    {supportedLanguages.map((lang) => (
                      <button
                        key={lang.code}
                        onClick={() => {
                          i18n.changeLanguage(lang.code);
                          setStep(1);
                        }}
                        className={cn(
                          "flex items-center gap-3 rounded-md border border-border px-4 py-3 text-left transition-colors hover:bg-muted/50 hover:border-foreground/20",
                        )}
                      >
                        <span className="text-sm font-medium">{lang.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {step === 1 && (
                <div className="space-y-5">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="bg-muted/50 p-2">
                      <Building2 className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div>
                      <h3 className="font-medium">{t("onboarding.step1.title")}</h3>
                      <p className="text-xs text-muted-foreground">
                        {t("onboarding.step1.subtitle")}
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">
                      {t("onboarding.step1.companyName")}
                    </label>
                    <input
                      className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50"
                      placeholder={t("onboarding.step1.companyNamePlaceholder")}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">
                      {t("onboarding.step1.missionLabel")}
                    </label>
                    <textarea
                      className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50 resize-none min-h-[60px]"
                      placeholder={t("onboarding.step1.missionPlaceholder")}
                      value={companyGoal}
                      onChange={(e) => setCompanyGoal(e.target.value)}
                    />
                  </div>

                  {/* Template selection */}
                  {!existingCompanyId && templateList && templateList.length > 0 && (
                    <div>
                      <label className="text-xs text-muted-foreground mb-2 block">
                        {t("onboarding.step1.templateLabel")}
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        {templateList.map((tpl) => (
                          <button
                            key={tpl.id}
                            className={cn(
                              "flex flex-col items-start gap-1 rounded-md border p-3 text-left text-xs transition-colors",
                              selectedTemplateId === tpl.id
                                ? "border-foreground bg-accent"
                                : "border-border hover:bg-accent/50"
                            )}
                            onClick={() => {
                              if (selectedTemplateId === tpl.id) {
                                setSelectedTemplateId(null);
                                setSelectedGoalRefs(new Set());
                              } else {
                                setSelectedTemplateId(tpl.id);
                                // Auto-select default goals
                                setSelectedGoalRefs(
                                  new Set(
                                    tpl.goals
                                      .filter((g) => g.default !== false)
                                      .map((g) => g.refKey),
                                  ),
                                );
                              }
                            }}
                          >
                            <div className="flex items-center gap-1.5">
                              <TemplateIcon icon={tpl.icon} className="h-3.5 w-3.5 text-muted-foreground" />
                              <span className="font-medium truncate">{t(`templateData.${tpl.slug}.name`, { defaultValue: tpl.name })}</span>
                            </div>
                            <span className="text-muted-foreground line-clamp-2 text-[10px] leading-relaxed">
                              {tpl.agentCount} {t("common.agents", { defaultValue: "agents" })}, {tpl.skillCount} {t("common.skills", { defaultValue: "skills" })}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Goal picker — shown when a template with goals is selected */}
                  {(() => {
                    const selectedTpl = templateList?.find((t) => t.id === selectedTemplateId);
                    if (!selectedTpl || selectedTpl.goals.length === 0) return null;

                    const projectNameMap = new Map(
                      selectedTpl.projects.map((p) => [p.refKey, p.name]),
                    );

                    return (
                      <div>
                        <label className="text-xs text-muted-foreground mb-2 block">
                          {t("onboarding.step1.goalsLabel", { defaultValue: "Goals" })}
                        </label>
                        <div className="space-y-1.5">
                          {selectedTpl.goals.map((goal) => {
                            const checked = selectedGoalRefs.has(goal.refKey);
                            return (
                              <label
                                key={goal.refKey}
                                className={cn(
                                  "flex items-start gap-2.5 rounded-md border p-2.5 text-xs cursor-pointer transition-colors",
                                  checked
                                    ? "border-foreground/40 bg-accent/50"
                                    : "border-border hover:bg-accent/30",
                                )}
                              >
                                <input
                                  type="checkbox"
                                  className="mt-0.5 accent-foreground"
                                  checked={checked}
                                  onChange={() => {
                                    setSelectedGoalRefs((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(goal.refKey)) {
                                        next.delete(goal.refKey);
                                      } else {
                                        next.add(goal.refKey);
                                      }
                                      return next;
                                    });
                                  }}
                                />
                                <div className="flex-1 min-w-0">
                                  <span className="font-medium">{tplLocale(selectedTpl, "goals", goal.refKey, "name") ?? goal.name}</span>
                                  {(tplLocale(selectedTpl, "goals", goal.refKey, "description") ?? goal.description) && (
                                    <p className="text-muted-foreground text-[10px] mt-0.5 leading-relaxed">
                                      {tplLocale(selectedTpl, "goals", goal.refKey, "description") ?? goal.description}
                                    </p>
                                  )}
                                  {goal.projectRefs.length > 0 && (
                                    <p className="text-muted-foreground/70 text-[10px] mt-0.5">
                                      {t("onboarding.step1.includesProjects", { defaultValue: "Includes:" })}{" "}
                                      {goal.projectRefs
                                        .map((ref) => tplLocale(selectedTpl, "projects", ref, "name") ?? projectNameMap.get(ref) ?? ref)
                                        .join(", ")}
                                    </p>
                                  )}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                        {selectedGoalRefs.size === 0 && (
                          <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-1.5">
                            {t("onboarding.step1.noGoalsWarning", { defaultValue: "No goals selected — only agents and skills will be created, without business projects." })}
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {step === 2 && (
                <div className="space-y-5">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="bg-muted/50 p-2">
                      <Bot className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div>
                      <h3 className="font-medium">{t("onboarding.step2.title")}</h3>
                      <p className="text-xs text-muted-foreground">
                        {t("onboarding.step2.subtitle")}
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">
                      {t("onboarding.step2.agentName")}
                    </label>
                    <input
                      className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50"
                      placeholder={t("onboarding.step2.agentNamePlaceholder")}
                      value={agentName}
                      onChange={(e) => setAgentName(e.target.value)}
                      autoFocus
                    />
                  </div>

                  {/* Adapter type radio cards */}
                  <div>
                    <label className="text-xs text-muted-foreground mb-2 block">
                      {t("onboarding.step2.adapterType")}
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        {
                          value: "claude_local" as const,
                          icon: Sparkles,
                          recommended: true,
                        },
                        {
                          value: "codex_local" as const,
                          icon: Code,
                          recommended: true,
                        },
                        {
                          value: "opencode_local" as const,
                          icon: OpenCodeLogoIcon,
                        },
                        {
                          value: "pi_local" as const,
                          icon: Terminal,
                        },
                        {
                          value: "openclaw_gateway" as const,
                          icon: Bot,
                        },
                        {
                          value: "cursor" as const,
                          icon: MousePointer2,
                        }
                      ] as const).map((opt) => (
                        <button
                          key={opt.value}
                          className={cn(
                            "flex flex-col items-center gap-1.5 rounded-md border p-3 text-xs transition-colors relative",
                            adapterType === opt.value
                              ? "border-foreground bg-accent"
                              : "border-border hover:bg-accent/50"
                          )}
                          onClick={() => {
                            const nextType = opt.value as AdapterType;
                            setAdapterType(nextType);
                            if (nextType === "codex_local" && !model) {
                              setModel(DEFAULT_CODEX_LOCAL_MODEL);
                            } else if (nextType === "cursor" && !model) {
                              setModel(DEFAULT_CURSOR_LOCAL_MODEL);
                            }
                            if (nextType === "opencode_local") {
                              if (!model.includes("/")) {
                                setModel("");
                              }
                              return;
                            }
                            setModel("");
                          }}
                        >
                          {"recommended" in opt && opt.recommended && (
                            <span className="absolute -top-1.5 right-1.5 bg-green-500 text-white text-[9px] font-semibold px-1.5 py-0.5 rounded-full leading-none">
                              {t("common.recommended")}
                            </span>
                          )}
                          <opt.icon className="h-4 w-4" />
                          <span className="font-medium">{t(`onboarding.step2.adapters.${opt.value}.label`)}</span>
                          <span className="text-muted-foreground text-[10px]">
                            {t(`onboarding.step2.adapters.${opt.value}.desc`)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Conditional adapter fields */}
                  {(adapterType === "claude_local" ||
                    adapterType === "codex_local" ||
                    adapterType === "opencode_local" ||
                    adapterType === "pi_local" ||
                    adapterType === "cursor") && (
                    <div className="space-y-3">
                      <div>
                        <div className="flex items-center gap-1.5 mb-1">
                          <label className="text-xs text-muted-foreground">
                            {t("onboarding.step2.workingDir")}
                          </label>
                          <HintIcon text={t("onboarding.step2.workingDirHint")} />
                        </div>
                        <div className="flex items-center gap-2 rounded-md border border-border px-2.5 py-1.5">
                          <FolderOpen className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          <input
                            className="w-full bg-transparent outline-none text-sm font-mono placeholder:text-muted-foreground/50"
                            placeholder={t("onboarding.step2.workingDirPlaceholder")}
                            value={cwd}
                            onChange={(e) => setCwd(sanitizePath(e.target.value))}
                            onPaste={(e) => {
                              e.preventDefault();
                              const pasted = e.clipboardData.getData("text");
                              setCwd(sanitizePath(pasted));
                            }}
                          />
                          <ChoosePathButton onSelect={(p) => setCwd(p)} />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">
                          {t("onboarding.step2.model")}
                        </label>
                        <Popover
                          open={modelOpen}
                          onOpenChange={(next) => {
                            setModelOpen(next);
                            if (!next) setModelSearch("");
                          }}
                        >
                          <PopoverTrigger asChild>
                            <button className="inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-sm hover:bg-accent/50 transition-colors w-full justify-between">
                              <span
                                className={cn(
                                  !model && "text-muted-foreground"
                                )}
                              >
                                {selectedModel
                                  ? selectedModel.label
                                  : model ||
                                    (adapterType === "opencode_local"
                                      ? t("onboarding.step2.selectModelRequired")
                                      : t("common.default"))}
                              </span>
                              <ChevronDown className="h-3 w-3 text-muted-foreground" />
                            </button>
                          </PopoverTrigger>
                          <PopoverContent
                            className="w-[var(--radix-popover-trigger-width)] p-1"
                            align="start"
                          >
                            <input
                              className="w-full px-2 py-1.5 text-xs bg-transparent outline-none border-b border-border mb-1 placeholder:text-muted-foreground/50"
                              placeholder={t("onboarding.step2.searchModels")}
                              value={modelSearch}
                              onChange={(e) => setModelSearch(e.target.value)}
                              autoFocus
                            />
                            {adapterType !== "opencode_local" && (
                              <button
                                className={cn(
                                  "flex items-center gap-2 w-full px-2 py-1.5 text-sm rounded hover:bg-accent/50",
                                  !model && "bg-accent"
                                )}
                                onClick={() => {
                                  setModel("");
                                  setModelOpen(false);
                                }}
                              >
                                  {t("common.default")}
                                </button>
                            )}
                            <div className="max-h-[240px] overflow-y-auto">
                              {groupedModels.map((group) => (
                                <div key={group.provider} className="mb-1 last:mb-0">
                                  {adapterType === "opencode_local" && (
                                    <div className="px-2 py-1 text-[10px] uppercase tracking-wide text-muted-foreground">
                                      {group.provider} ({group.entries.length})
                                    </div>
                                  )}
                                  {group.entries.map((m) => (
                                    <button
                                      key={m.id}
                                      className={cn(
                                        "flex items-center w-full px-2 py-1.5 text-sm rounded hover:bg-accent/50",
                                        m.id === model && "bg-accent"
                                      )}
                                      onClick={() => {
                                        setModel(m.id);
                                        setModelOpen(false);
                                      }}
                                    >
                                      <span className="block w-full text-left truncate" title={m.id}>
                                        {adapterType === "opencode_local" ? extractModelName(m.id) : m.label}
                                      </span>
                                    </button>
                                  ))}
                                </div>
                              ))}
                            </div>
                            {filteredModels.length === 0 && (
                              <p className="px-2 py-1.5 text-xs text-muted-foreground">
                                {t("onboarding.step2.noModelsDiscovered")}
                              </p>
                            )}
                          </PopoverContent>
                        </Popover>
                      </div>
                    </div>
                  )}

                  {isLocalAdapter && (
                    <div className="space-y-2 rounded-md border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-medium">
                            {t("onboarding.step2.envCheck")}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {t("onboarding.step2.envCheckDesc")}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          disabled={adapterEnvLoading}
                          onClick={() => void runAdapterEnvironmentTest()}
                        >
                          {adapterEnvLoading ? t("common.testing") : t("onboarding.step2.testNow")}
                        </Button>
                      </div>

                      {adapterEnvError && (
                        <div className="rounded-md border border-destructive/30 bg-destructive/10 px-2.5 py-2 text-[11px] text-destructive">
                          {adapterEnvError}
                        </div>
                      )}

                      {adapterEnvResult && (
                        <AdapterEnvironmentResult result={adapterEnvResult} />
                      )}

                      {shouldSuggestUnsetAnthropicApiKey && (
                        <div className="rounded-md border border-amber-300/60 bg-amber-50/40 px-2.5 py-2 space-y-2">
                          <p className="text-[11px] text-amber-900/90 leading-relaxed">
                            {t("onboarding.step2.anthropicKeyWarning").split(/<mono>|<\/mono>/).map((part, i) =>
                              i % 2 === 1 ? <span key={i} className="font-mono">{part}</span> : part
                            )}
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 px-2.5 text-xs"
                            disabled={adapterEnvLoading || unsetAnthropicLoading}
                            onClick={() => void handleUnsetAnthropicApiKey()}
                          >
                            {unsetAnthropicLoading ? t("common.retrying") : t("onboarding.step2.unsetAnthropicKey")}
                          </Button>
                        </div>
                      )}

                      <div className="rounded-md border border-border/70 bg-muted/20 px-2.5 py-2 text-[11px] space-y-1.5">
                        <p className="font-medium">{t("onboarding.step2.manualDebug")}</p>
                        <p className="text-muted-foreground font-mono break-all">
                          {adapterType === "cursor"
                            ? `${effectiveAdapterCommand} -p --mode ask --output-format json \"Respond with hello.\"`
                            : adapterType === "codex_local"
                            ? `${effectiveAdapterCommand} exec --json -`
                            : adapterType === "opencode_local"
                              ? `${effectiveAdapterCommand} run --format json "Respond with hello."`
                            : `${effectiveAdapterCommand} --print - --output-format stream-json --verbose`}
                        </p>
                        <p className="text-muted-foreground">
                          {t("onboarding.step2.prompt")}:{" "}
                          <span className="font-mono">{t("onboarding.step2.respondWithHello")}</span>
                        </p>
                        {adapterType === "cursor" || adapterType === "codex_local" || adapterType === "opencode_local" ? (
                          <p className="text-muted-foreground">
                            If auth fails, set{" "}
                            <span className="font-mono">
                              {adapterType === "cursor" ? "CURSOR_API_KEY" : "OPENAI_API_KEY"}
                            </span>{" "}
                            in
                            env or run{" "}
                            <span className="font-mono">
                              {adapterType === "cursor"
                                ? "agent login"
                                : adapterType === "codex_local"
                                  ? "codex login"
                                  : "opencode auth login"}
                            </span>.
                          </p>
                        ) : (
                          <p className="text-muted-foreground">
                            If login is required, run{" "}
                            <span className="font-mono">claude login</span> and
                            retry.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {adapterType === "process" && (
                    <div className="space-y-3">
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">
                          {t("onboarding.step2.command")}
                        </label>
                        <input
                          className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm font-mono outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50"
                          placeholder={t("onboarding.step2.commandPlaceholder")}
                          value={command}
                          onChange={(e) => setCommand(e.target.value)}
                        />
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">
                          {t("onboarding.step2.args")}
                        </label>
                        <input
                          className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm font-mono outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50"
                          placeholder={t("onboarding.step2.argsPlaceholder")}
                          value={args}
                          onChange={(e) => setArgs(e.target.value)}
                        />
                      </div>
                    </div>
                  )}

                  {(adapterType === "http" || adapterType === "openclaw_gateway") && (
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">
                        {adapterType === "openclaw_gateway" ? t("onboarding.step2.gatewayUrl") : t("onboarding.step2.webhookUrl")}
                      </label>
                      <input
                        className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm font-mono outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50"
                        placeholder={adapterType === "openclaw_gateway" ? t("onboarding.step2.gatewayPlaceholder") : t("onboarding.step2.webhookPlaceholder")}
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                      />
                    </div>
                  )}
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="bg-muted/50 p-2">
                      <ListTodo className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div>
                      <h3 className="font-medium">{t("onboarding.step3.title")}</h3>
                      <p className="text-xs text-muted-foreground">
                        {t("onboarding.step3.subtitle")}
                      </p>
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">
                      {t("onboarding.step3.taskTitle")}
                    </label>
                    <input
                      className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50"
                      placeholder={t("onboarding.step3.taskTitlePlaceholder")}
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="text-xs text-muted-foreground mb-1 block">
                      {t("onboarding.step3.descriptionLabel")}
                    </label>
                    <textarea
                      ref={textareaRef}
                      className="w-full rounded-md border border-border bg-transparent px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-ring placeholder:text-muted-foreground/50 resize-none min-h-[120px] max-h-[300px] overflow-y-auto"
                      placeholder={t("onboarding.step3.descriptionPlaceholder")}
                      value={taskDescription}
                      onChange={(e) => setTaskDescription(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-5">
                  <div className="flex items-center gap-3 mb-1">
                    <div className="bg-muted/50 p-2">
                      <Rocket className="h-5 w-5 text-muted-foreground" />
                    </div>
                    <div>
                      <h3 className="font-medium">{t("onboarding.step4.title")}</h3>
                      <p className="text-xs text-muted-foreground">
                        {templateResult
                          ? t("onboarding.step4.templateSubtitle", { defaultValue: "Your company has been set up from the template. Click Launch to wake up your agents." })
                          : t("onboarding.step4.subtitle")}
                      </p>
                    </div>
                  </div>
                  <div className="border border-border divide-y divide-border">
                    <div className="flex items-center gap-3 px-3 py-2.5">
                      <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {companyName}
                        </p>
                        <p className="text-xs text-muted-foreground">{t("common.company")}</p>
                      </div>
                      <Check className="h-4 w-4 text-green-500 shrink-0" />
                    </div>
                    {templateResult ? (
                      <>
                        <div className="flex items-center gap-3 px-3 py-2.5">
                          <LayoutTemplate className="h-4 w-4 text-muted-foreground shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">
                              {(() => { const tpl = templateList?.find((t2) => t2.id === selectedTemplateId); return tpl ? t(`templateData.${tpl.slug}.name`, { defaultValue: tpl.name }) : t("common.template", { defaultValue: "Template" }); })()}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {t("onboarding.step4.templateSummary", {
                                agents: templateResult.agentsCreated,
                                goals: templateResult.goalsCreated,
                                projects: templateResult.projectsCreated,
                                defaultValue: `${templateResult.agentsCreated} agents, ${templateResult.goalsCreated} goals, ${templateResult.projectsCreated} projects`,
                              })}
                            </p>
                          </div>
                          <Check className="h-4 w-4 text-green-500 shrink-0" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-3 px-3 py-2.5">
                          <Bot className="h-4 w-4 text-muted-foreground shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">
                              {agentName}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {getUIAdapter(adapterType).label}
                            </p>
                          </div>
                          <Check className="h-4 w-4 text-green-500 shrink-0" />
                        </div>
                        <div className="flex items-center gap-3 px-3 py-2.5">
                          <ListTodo className="h-4 w-4 text-muted-foreground shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">
                              {taskTitle}
                            </p>
                            <p className="text-xs text-muted-foreground">{t("common.task")}</p>
                          </div>
                          <Check className="h-4 w-4 text-green-500 shrink-0" />
                        </div>
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Error */}
              {error && (
                <div className="mt-3">
                  <p className="text-xs text-destructive">{error}</p>
                </div>
              )}

              {/* Footer navigation */}
              <div className="flex items-center justify-between mt-8">
                <div>
                  {step > 0 && step > (onboardingOptions.initialStep ?? 0) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setStep((step - 1) as Step)}
                      disabled={loading}
                    >
                      <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                      {t("common.back")}
                    </Button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {step === 1 && (
                    <Button
                      size="sm"
                      disabled={!companyName.trim() || loading}
                      onClick={handleStep1Next}
                    >
                      {loading ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5 mr-1" />
                      )}
                      {loading ? t("common.creating") : t("common.next")}
                    </Button>
                  )}
                  {step >= 2 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={loading}
                      onClick={handleSkip}
                    >
                      {t("common.skip", { defaultValue: "Skip" })}
                    </Button>
                  )}
                  {step === 2 && (
                    <Button
                      size="sm"
                      disabled={
                        !agentName.trim() || loading || adapterEnvLoading
                      }
                      onClick={handleStep2Next}
                    >
                      {loading ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5 mr-1" />
                      )}
                      {loading ? t("common.creating") : t("common.next")}
                    </Button>
                  )}
                  {step === 3 && (
                    <Button
                      size="sm"
                      disabled={!taskTitle.trim() || loading}
                      onClick={handleStep3Next}
                    >
                      {loading ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                      ) : (
                        <ArrowRight className="h-3.5 w-3.5 mr-1" />
                      )}
                      {loading ? t("common.creating") : t("common.next")}
                    </Button>
                  )}
                  {step === 4 && (
                    <Button size="sm" disabled={loading} onClick={() => void handleLaunch()}>
                      {loading ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                      ) : (
                        <Rocket className="h-3.5 w-3.5 mr-1" />
                      )}
                      {t("onboarding.step4.launch", { defaultValue: "Launch" })}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right half — ASCII art (hidden on mobile) */}
          <div className="hidden md:block w-1/2 overflow-hidden">
            <AsciiArtAnimation />
          </div>
        </div>
      </DialogPortal>
    </Dialog>
  );
}

const TEMPLATE_ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  "pen-tool": PenTool,
  code: Code,
  headphones: Headphones,
  lightbulb: Lightbulb,
  rocket: Rocket,
  globe: Globe,
};

function TemplateIcon({ icon, className }: { icon: string | null; className?: string }) {
  const Icon = icon ? TEMPLATE_ICON_MAP[icon] ?? Users : Users;
  return <Icon className={className} />;
}

function AdapterEnvironmentResult({
  result
}: {
  result: AdapterEnvironmentTestResult;
}) {
  const { t } = useTranslation();
  const statusLabel =
    result.status === "pass"
      ? t("common.passed")
      : result.status === "warn"
        ? t("common.warnings")
        : t("common.failed");
  const statusClass =
    result.status === "pass"
      ? "text-green-700 dark:text-green-300 border-green-300 dark:border-green-500/40 bg-green-50 dark:bg-green-500/10"
      : result.status === "warn"
        ? "text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10"
        : "text-red-700 dark:text-red-300 border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10";

  return (
    <div className={`rounded-md border px-2.5 py-2 text-[11px] ${statusClass}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{statusLabel}</span>
        <span className="opacity-80">
          {new Date(result.testedAt).toLocaleTimeString()}
        </span>
      </div>
      <div className="mt-1.5 space-y-1">
        {result.checks.map((check, idx) => (
          <div
            key={`${check.code}-${idx}`}
            className="leading-relaxed break-words"
          >
            <span className="font-medium uppercase tracking-wide opacity-80">
              {check.level}
            </span>
            <span className="mx-1 opacity-60">·</span>
            <span>{check.message}</span>
            {check.detail && (
              <span className="block opacity-75 break-all">
                ({check.detail})
              </span>
            )}
            {check.hint && (
              <span className="block opacity-90 break-words">
                {t("common.hint")}: {check.hint}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

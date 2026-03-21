export interface DashboardSummary {
  companyId: string;
  agents: {
    active: number;
    running: number;
    paused: number;
    error: number;
  };
  tasks: {
    open: number;
    inProgress: number;
    blocked: number;
    done: number;
  };
  costs: {
    monthSpendCents: number;
    monthBudgetCents: number;
    monthUtilizationPercent: number;
  };
  pendingApprovals: number;
  staleTasks: number;

  // Enriched sections
  weeklyDeliverables: {
    id: string;
    identifier: string | null;
    title: string;
    completedAt: Date | null;
    agentName: string | null;
  }[];
  blockedTasks: {
    id: string;
    identifier: string | null;
    title: string;
    priority: string | null;
    updatedAt: Date;
    agentName: string | null;
  }[];
  costByAgent: {
    agentId: string | null;
    agentName: string | null;
    costCents: number;
  }[];
  errorCategoryStats: {
    category: string | null;
    count: number;
  }[];
  pendingApprovalDetails: {
    id: string;
    type: string;
    status: string;
    createdAt: Date;
    requesterName: string | null;
  }[];
}

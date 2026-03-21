import { eq, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, agentRuntimeState, costEvents } from "@arkvo/db";
import type { AdapterExecutionResult } from "../../adapters/index.js";
import { ensureRuntimeState } from "./session.js";

export async function updateRuntimeState(
  db: Db,
  agent: typeof agents.$inferSelect,
  run: { id: string; status: string },
  result: Pick<
    AdapterExecutionResult,
    "usage" | "costUsd" | "errorMessage" | "provider" | "model"
  >,
  session: { legacySessionId: string | null },
) {
  await ensureRuntimeState(db, agent);
  const usage = result.usage;
  const inputTokens = usage?.inputTokens ?? 0;
  const outputTokens = usage?.outputTokens ?? 0;
  const cachedInputTokens = usage?.cachedInputTokens ?? 0;
  const additionalCostCents = Math.max(0, Math.round((result.costUsd ?? 0) * 100));
  const hasTokenUsage = inputTokens > 0 || outputTokens > 0 || cachedInputTokens > 0;

  await db
    .update(agentRuntimeState)
    .set({
      adapterType: agent.adapterType,
      sessionId: session.legacySessionId,
      lastRunId: run.id,
      lastRunStatus: run.status,
      lastError: result.errorMessage ?? null,
      totalInputTokens: sql`${agentRuntimeState.totalInputTokens} + ${inputTokens}`,
      totalOutputTokens: sql`${agentRuntimeState.totalOutputTokens} + ${outputTokens}`,
      totalCachedInputTokens: sql`${agentRuntimeState.totalCachedInputTokens} + ${cachedInputTokens}`,
      totalCostCents: sql`${agentRuntimeState.totalCostCents} + ${additionalCostCents}`,
      updatedAt: new Date(),
    })
    .where(eq(agentRuntimeState.agentId, agent.id));

  if (additionalCostCents > 0 || hasTokenUsage) {
    await db.insert(costEvents).values({
      companyId: agent.companyId,
      agentId: agent.id,
      provider: result.provider ?? "unknown",
      model: result.model ?? "unknown",
      inputTokens,
      outputTokens,
      costCents: additionalCostCents,
      occurredAt: new Date(),
    });
  }

  if (additionalCostCents > 0) {
    await db
      .update(agents)
      .set({
        spentMonthlyCents: sql`${agents.spentMonthlyCents} + ${additionalCostCents}`,
        updatedAt: new Date(),
      })
      .where(eq(agents.id, agent.id));
  }
}

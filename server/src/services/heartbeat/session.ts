import { eq, and } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, agentRuntimeState, agentTaskSessions } from "@arkvo/db";
import { getRuntimeState, getTaskSession } from "./queries.js";

export async function upsertTaskSession(
  db: Db,
  input: {
    companyId: string;
    agentId: string;
    adapterType: string;
    taskKey: string;
    sessionParamsJson: Record<string, unknown> | null;
    sessionDisplayId: string | null;
    lastRunId: string | null;
    lastError: string | null;
  },
) {
  const existing = await getTaskSession(
    db,
    input.companyId,
    input.agentId,
    input.adapterType,
    input.taskKey,
  );
  if (existing) {
    return db
      .update(agentTaskSessions)
      .set({
        sessionParamsJson: input.sessionParamsJson,
        sessionDisplayId: input.sessionDisplayId,
        lastRunId: input.lastRunId,
        lastError: input.lastError,
        updatedAt: new Date(),
      })
      .where(eq(agentTaskSessions.id, existing.id))
      .returning()
      .then((rows) => rows[0] ?? null);
  }

  return db
    .insert(agentTaskSessions)
    .values({
      companyId: input.companyId,
      agentId: input.agentId,
      adapterType: input.adapterType,
      taskKey: input.taskKey,
      sessionParamsJson: input.sessionParamsJson,
      sessionDisplayId: input.sessionDisplayId,
      lastRunId: input.lastRunId,
      lastError: input.lastError,
    })
    .returning()
    .then((rows) => rows[0] ?? null);
}

export async function clearTaskSessions(
  db: Db,
  companyId: string,
  agentId: string,
  opts?: { taskKey?: string | null; adapterType?: string | null },
): Promise<number> {
  const conditions = [
    eq(agentTaskSessions.companyId, companyId),
    eq(agentTaskSessions.agentId, agentId),
  ];
  if (opts?.taskKey) {
    conditions.push(eq(agentTaskSessions.taskKey, opts.taskKey));
  }
  if (opts?.adapterType) {
    conditions.push(eq(agentTaskSessions.adapterType, opts.adapterType));
  }

  return db
    .delete(agentTaskSessions)
    .where(and(...conditions))
    .returning()
    .then((rows) => rows.length);
}

export async function ensureRuntimeState(db: Db, agent: typeof agents.$inferSelect) {
  const existing = await getRuntimeState(db, agent.id);
  if (existing) return existing;

  return db
    .insert(agentRuntimeState)
    .values({
      agentId: agent.id,
      companyId: agent.companyId,
      adapterType: agent.adapterType,
      stateJson: {},
    })
    .returning()
    .then((rows) => rows[0]);
}

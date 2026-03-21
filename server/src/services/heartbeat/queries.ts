import { eq, and } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import {
  agents,
  agentRuntimeState,
  agentTaskSessions,
  heartbeatRuns,
} from "@arkvo/db";

export async function getAgent(db: Db, agentId: string) {
  return db
    .select()
    .from(agents)
    .where(eq(agents.id, agentId))
    .then((rows) => rows[0] ?? null);
}

export async function getRun(db: Db, runId: string) {
  return db
    .select()
    .from(heartbeatRuns)
    .where(eq(heartbeatRuns.id, runId))
    .then((rows) => rows[0] ?? null);
}

export async function getRuntimeState(db: Db, agentId: string) {
  return db
    .select()
    .from(agentRuntimeState)
    .where(eq(agentRuntimeState.agentId, agentId))
    .then((rows) => rows[0] ?? null);
}

export async function getTaskSession(
  db: Db,
  companyId: string,
  agentId: string,
  adapterType: string,
  taskKey: string,
) {
  return db
    .select()
    .from(agentTaskSessions)
    .where(
      and(
        eq(agentTaskSessions.companyId, companyId),
        eq(agentTaskSessions.agentId, agentId),
        eq(agentTaskSessions.adapterType, adapterType),
        eq(agentTaskSessions.taskKey, taskKey),
      ),
    )
    .then((rows) => rows[0] ?? null);
}

import { eq } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { agents, agentWakeupRequests, heartbeatRuns, heartbeatRunEvents } from "@arkvo/db";
import { publishLiveEvent } from "../live-events.js";

export async function setRunStatus(
  db: Db,
  runId: string,
  status: string,
  patch?: Partial<typeof heartbeatRuns.$inferInsert>,
) {
  const updated = await db
    .update(heartbeatRuns)
    .set({ status, ...patch, updatedAt: new Date() })
    .where(eq(heartbeatRuns.id, runId))
    .returning()
    .then((rows) => rows[0] ?? null);

  if (updated) {
    publishLiveEvent({
      companyId: updated.companyId,
      type: "heartbeat.run.status",
      payload: {
        runId: updated.id,
        agentId: updated.agentId,
        status: updated.status,
        invocationSource: updated.invocationSource,
        triggerDetail: updated.triggerDetail,
        error: updated.error ?? null,
        errorCode: updated.errorCode ?? null,
        startedAt: updated.startedAt ? new Date(updated.startedAt).toISOString() : null,
        finishedAt: updated.finishedAt ? new Date(updated.finishedAt).toISOString() : null,
      },
    });
  }

  return updated;
}

export async function setWakeupStatus(
  db: Db,
  wakeupRequestId: string | null | undefined,
  status: string,
  patch?: Partial<typeof agentWakeupRequests.$inferInsert>,
) {
  if (!wakeupRequestId) return;
  await db
    .update(agentWakeupRequests)
    .set({ status, ...patch, updatedAt: new Date() })
    .where(eq(agentWakeupRequests.id, wakeupRequestId));
}

export async function appendRunEvent(
  db: Db,
  run: typeof heartbeatRuns.$inferSelect,
  seq: number,
  event: {
    eventType: string;
    stream?: "system" | "stdout" | "stderr";
    level?: "info" | "warn" | "error";
    color?: string;
    message?: string;
    payload?: Record<string, unknown>;
  },
) {
  await db.insert(heartbeatRunEvents).values({
    companyId: run.companyId,
    runId: run.id,
    agentId: run.agentId,
    seq,
    eventType: event.eventType,
    stream: event.stream,
    level: event.level,
    color: event.color,
    message: event.message,
    payload: event.payload,
  });

  publishLiveEvent({
    companyId: run.companyId,
    type: "heartbeat.run.event",
    payload: {
      runId: run.id,
      agentId: run.agentId,
      seq,
      eventType: event.eventType,
      stream: event.stream ?? null,
      level: event.level ?? null,
      color: event.color ?? null,
      message: event.message ?? null,
      payload: event.payload ?? null,
    },
  });
}

export async function finalizeAgentStatus(
  db: Db,
  agentId: string,
  outcome: "succeeded" | "failed" | "cancelled" | "timed_out",
  countRunningRunsForAgent: (agentId: string) => Promise<number>,
) {
  const existing = await db
    .select()
    .from(agents)
    .where(eq(agents.id, agentId))
    .then((rows) => rows[0] ?? null);
  if (!existing) return;

  if (existing.status === "paused" || existing.status === "terminated") {
    return;
  }

  const runningCount = await countRunningRunsForAgent(agentId);
  const nextStatus =
    runningCount > 0
      ? "running"
      : outcome === "succeeded" || outcome === "cancelled"
        ? "idle"
        : "error";

  const updated = await db
    .update(agents)
    .set({ status: nextStatus, lastHeartbeatAt: new Date(), updatedAt: new Date() })
    .where(eq(agents.id, agentId))
    .returning()
    .then((rows) => rows[0] ?? null);

  if (updated) {
    publishLiveEvent({
      companyId: updated.companyId,
      type: "agent.status",
      payload: {
        agentId: updated.id,
        status: updated.status,
        lastHeartbeatAt: updated.lastHeartbeatAt
          ? new Date(updated.lastHeartbeatAt).toISOString()
          : null,
        outcome,
      },
    });
  }
}

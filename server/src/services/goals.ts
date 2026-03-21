import { eq, sql } from "drizzle-orm";
import type { Db } from "@arkvo/db";
import { goals, costEvents } from "@arkvo/db";

export function goalService(db: Db) {
  return {
    list: (companyId: string) => db.select().from(goals).where(eq(goals.companyId, companyId)),

    getById: (id: string) =>
      db
        .select()
        .from(goals)
        .where(eq(goals.id, id))
        .then((rows) => rows[0] ?? null),

    create: (companyId: string, data: Omit<typeof goals.$inferInsert, "companyId">) =>
      db
        .insert(goals)
        .values({ ...data, companyId })
        .returning()
        .then((rows) => rows[0]),

    update: (id: string, data: Partial<typeof goals.$inferInsert>) =>
      db
        .update(goals)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(goals.id, id))
        .returning()
        .then((rows) => rows[0] ?? null),

    remove: (id: string) =>
      db
        .delete(goals)
        .where(eq(goals.id, id))
        .returning()
        .then((rows) => rows[0] ?? null),

    /**
     * Walk parentId chain upward from the given goal, returning the full
     * ancestor chain from leaf to root. Limits depth to 20 to prevent loops.
     */
    getGoalChain: async (goalId: string) => {
      const chain: (typeof goals.$inferSelect)[] = [];
      let currentId: string | null = goalId;
      const visited = new Set<string>();

      while (currentId && chain.length < 20) {
        if (visited.has(currentId)) break;
        visited.add(currentId);

        const goal: typeof goals.$inferSelect | null = await db
          .select()
          .from(goals)
          .where(eq(goals.id, currentId))
          .then((rows) => rows[0] ?? null);

        if (!goal) break;
        chain.push(goal);
        currentId = goal.parentId;
      }

      return chain;
    },

    /**
     * Sum all cost_events charged to this goal. Returns { spentCents, budgetCents }.
     */
    getBudgetSummary: async (goalId: string) => {
      const goal = await db
        .select()
        .from(goals)
        .where(eq(goals.id, goalId))
        .then((rows) => rows[0] ?? null);

      if (!goal) return null;

      const [{ total }] = await db
        .select({
          total: sql<number>`coalesce(sum(${costEvents.costCents}), 0)::int`,
        })
        .from(costEvents)
        .where(eq(costEvents.goalId, goalId));

      return {
        goalId,
        budgetCents: goal.budgetCents,
        spentCents: Number(total),
        remainingCents: goal.budgetCents > 0 ? goal.budgetCents - Number(total) : 0,
      };
    },
  };
}

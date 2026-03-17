import { pgTable, uuid, text, timestamp, integer } from "drizzle-orm/pg-core";

export const licenses = pgTable("licenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id"), // legacy — nullable after migration to instance-level
  licenseKey: text("license_key").notNull(),
  tier: text("tier").notNull().default("trial"),
  maxAgents: integer("max_agents").notNull().default(2),
  licenseeEmail: text("licensee_email"),
  licenseeName: text("licensee_name"),
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  activatedAt: timestamp("activated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

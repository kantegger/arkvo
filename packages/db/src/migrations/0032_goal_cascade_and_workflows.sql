-- Phase 1: Goal Cascade — add priority and budget to goals
ALTER TABLE "goals" ADD COLUMN IF NOT EXISTS "priority" integer NOT NULL DEFAULT 0;
ALTER TABLE "goals" ADD COLUMN IF NOT EXISTS "budget_cents" integer NOT NULL DEFAULT 0;

-- Phase 3: Project-scoped skills junction table
CREATE TABLE IF NOT EXISTS "project_skills" (
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "skill_id" uuid NOT NULL REFERENCES "skills"("id") ON DELETE CASCADE,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "project_skills_pk" PRIMARY KEY ("project_id", "skill_id")
);
CREATE INDEX IF NOT EXISTS "project_skills_project_idx" ON "project_skills" ("project_id");
CREATE INDEX IF NOT EXISTS "project_skills_skill_idx" ON "project_skills" ("skill_id");
CREATE INDEX IF NOT EXISTS "project_skills_company_idx" ON "project_skills" ("company_id");

-- Phase 4: Workflow templates
CREATE TABLE IF NOT EXISTS "workflow_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "companies"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "description" text,
  "steps" jsonb NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "created_by_user_id" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "workflow_templates_company_idx" ON "workflow_templates" ("company_id");

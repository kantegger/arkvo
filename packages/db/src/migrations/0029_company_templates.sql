CREATE TABLE IF NOT EXISTS "company_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "slug" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "description" text,
  "icon" text,
  "category" text,
  "version" text NOT NULL DEFAULT '1.0.0',
  "blueprint" jsonb NOT NULL,
  "built_in" boolean NOT NULL DEFAULT false,
  "enabled" boolean NOT NULL DEFAULT true,
  "created_by_user_id" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);
-->statement-breakpoint
CREATE INDEX IF NOT EXISTS "company_templates_slug_idx" ON "company_templates" USING btree ("slug");
-->statement-breakpoint
CREATE INDEX IF NOT EXISTS "company_templates_category_idx" ON "company_templates" USING btree ("category");

-- Add licenses table for license key management

CREATE TABLE IF NOT EXISTS "licenses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL UNIQUE REFERENCES "companies"("id"),
  "license_key" text NOT NULL,
  "tier" text NOT NULL DEFAULT 'trial',
  "max_agents" integer NOT NULL DEFAULT 2,
  "licensee_email" text,
  "licensee_name" text,
  "issued_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "activated_at" timestamp with time zone NOT NULL DEFAULT now(),
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

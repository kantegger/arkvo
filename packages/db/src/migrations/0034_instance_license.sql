-- Migrate licenses from per-company to instance-level (singleton).
-- Drop the company_id constraint and keep only the latest/highest-tier license row.

-- Step 1: Drop the unique constraint on company_id
ALTER TABLE "licenses" DROP CONSTRAINT IF EXISTS "licenses_company_id_unique";

-- Step 2: Drop the foreign key constraint on company_id
ALTER TABLE "licenses" DROP CONSTRAINT IF EXISTS "licenses_company_id_companies_id_fk";

-- Step 3: Allow company_id to be null (backward compat for existing rows)
ALTER TABLE "licenses" ALTER COLUMN "company_id" DROP NOT NULL;

-- Step 4: If multiple license rows exist, keep only the one with the highest tier.
-- Tier priority: enterprise > pro > starter > trial
DELETE FROM "licenses" WHERE id NOT IN (
  SELECT id FROM "licenses"
  ORDER BY
    CASE tier
      WHEN 'enterprise' THEN 4
      WHEN 'pro' THEN 3
      WHEN 'starter' THEN 2
      WHEN 'trial' THEN 1
      ELSE 0
    END DESC,
    "activated_at" DESC
  LIMIT 1
);

-- Step 5: Null out company_id on the remaining row (it's now instance-level)
UPDATE "licenses" SET "company_id" = NULL;

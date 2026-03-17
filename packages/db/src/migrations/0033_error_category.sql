-- Add error_category column to heartbeat_runs (preserves original error_code)
ALTER TABLE "heartbeat_runs" ADD COLUMN IF NOT EXISTS "error_category" text;

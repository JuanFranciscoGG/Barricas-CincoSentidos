-- Bottle count can be marked as an estimate (shown to the customer as "estimadas").
-- Non-destructive: existing records keep "false" (final count). Safe to re-run.
-- Rollback: ALTER TABLE "BottlingRecord" DROP COLUMN "bottleCountEstimated";
ALTER TABLE "BottlingRecord" ADD COLUMN IF NOT EXISTS "bottleCountEstimated" BOOLEAN NOT NULL DEFAULT false;

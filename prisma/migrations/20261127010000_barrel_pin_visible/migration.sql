-- Barrel PIN visible to Dirección: an encrypted (AES-256-GCM) copy of the shared
-- PIN, written when the PIN is set through the activation/reset link. Login keeps
-- verifying against "pinHash" only. Existing PINs stay hash-only (NULL here) until
-- they are reset. Non-destructive and safe to re-run.
-- Rollback: ALTER TABLE "Barrel" DROP COLUMN "pinEncrypted";
ALTER TABLE "Barrel" ADD COLUMN IF NOT EXISTS "pinEncrypted" TEXT;

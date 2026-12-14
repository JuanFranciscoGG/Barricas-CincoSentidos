// A blocked staff login keeps its row (operations and other records point to it) but its password
// hash is replaced by this prefix + the bcrypt hash of a random secret. The prefix makes the hash
// impossible to match (it is no longer a valid bcrypt string) and lets the panel show «Bloqueado»
// without a schema change. Used by the panel (src/lib/staff-users.ts), the terminal script
// (prisma/users.ts) and password checks (src/lib/password.ts).
export const DISABLED_HASH_PREFIX = "!disabled!";

export function isDisabledHash(passwordHash: string): boolean {
  return passwordHash.startsWith(DISABLED_HASH_PREFIX);
}

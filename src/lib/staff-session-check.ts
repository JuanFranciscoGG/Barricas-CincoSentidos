import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Audit 2026-12 (AUTH-01): binds a staff session to the password it was opened with.
 *
 * The staff cookie only held the user id, and `npm run db:users disable` (or a password change)
 * only replaces the password hash — so a session opened before that kept working until the cookie
 * expired (iron-session default: 14 days). The session now stores a keyed fingerprint of the
 * password hash; changing or disabling the password changes the hash, and every existing session
 * of that user stops being accepted on its next request. Nothing about the hash itself is exposed:
 * the fingerprint is an HMAC with the server secret, and the cookie is encrypted anyway.
 */
export function passwordFingerprint(passwordHash: string, secret = process.env.SESSION_SECRET ?? ""): string {
  if (secret.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters.");
  return createHmac("sha256", `staff-session:${secret}`).update(passwordHash).digest("base64url").slice(0, 22);
}

/** True only when the session carries the fingerprint of the user's CURRENT password hash. */
export function sessionMatchesPassword(sessionFingerprint: string | undefined, passwordHash: string, secret?: string): boolean {
  if (!sessionFingerprint) return false; // sessions opened before this check: one re-login
  const expected = Buffer.from(passwordFingerprint(passwordHash, secret));
  const given = Buffer.from(sessionFingerprint);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** Absolute lifetime of a staff session (was the iron-session default of 14 days). */
export const STAFF_SESSION_TTL_SEC = 12 * 60 * 60;

import "server-only";
import bcrypt from "bcryptjs";
import { isDisabledHash } from "@/lib/staff-disabled";

const ROUNDS = 10;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  // A blocked login never matches; still pay one comparison so timing does not reveal it.
  if (isDisabledHash(hash)) return (await bcrypt.compare(plain, DUMMY_PASSWORD_HASH), false);
  return bcrypt.compare(plain, hash);
}

// Compared against when the email does not exist, so a failed login takes the
// same time either way (same cost factor as real password hashes).
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync("dummy-password-never-matches", ROUNDS);

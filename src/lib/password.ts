import "server-only";
import bcrypt from "bcryptjs";

const ROUNDS = 10;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// Compared against when the email does not exist, so a failed login takes the
// same time either way (same cost factor as real password hashes).
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync("dummy-password-never-matches", ROUNDS);

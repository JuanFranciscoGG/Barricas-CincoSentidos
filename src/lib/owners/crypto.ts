import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";

/** PINs are exactly six digits. Kept simple for a phone keypad; protected by lockouts + a salted hash. */
export const PIN_REGEX = /^\d{6}$/;

// A PIN has only 10^6 values, so the hash cost matters less than the lockout
// policy — but we still use a salted, adaptive hash (bcrypt, already in the stack).
const BCRYPT_ROUNDS = 12;

export function isValidPin(pin: unknown): pin is string {
  return typeof pin === "string" && PIN_REGEX.test(pin);
}

export function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, BCRYPT_ROUNDS);
}

export function comparePin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash);
}

// Compared against when an owner has no PIN (or does not exist) so the response
// time does not reveal which case applied.
export const DUMMY_PIN_HASH = bcrypt.hashSync("000000", BCRYPT_ROUNDS);

/**
 * Recoverable copy of a barrel PIN, so Dirección can see it. AES-256-GCM with a
 * key from PIN_ENCRYPTION_KEY (32 bytes, hex or base64) or, if unset, derived
 * from SESSION_SECRET. Login never uses this — only the bcrypt hash.
 */
function pinKey(): Buffer {
  const raw = process.env.PIN_ENCRYPTION_KEY;
  if (raw) {
    const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
    if (key.length !== 32) throw new Error("PIN_ENCRYPTION_KEY must be 32 bytes (64 hex chars or base64).");
    return key;
  }
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET (or PIN_ENCRYPTION_KEY) is required to store PINs.");
  return Buffer.from(hkdfSync("sha256", secret, "barricas", "barrel-pin-reveal-v1", 32));
}

export function encryptPin(pin: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", pinKey(), iv);
  const data = Buffer.concat([cipher.update(pin, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

/** Null when the value is missing, malformed or was encrypted with another key. */
export function decryptPin(value: string | null | undefined): string | null {
  if (!value) return null;
  const [v, iv, tag, data] = value.split(".");
  if (v !== "v1" || !iv || !tag || !data) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", pinKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const pin = Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
    return isValidPin(pin) ? pin : null;
  } catch {
    return null;
  }
}

/** 256-bit single-use token, URL-safe. Only its hash is ever stored. */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function newIdempotencyKey(): string {
  return randomUUID();
}

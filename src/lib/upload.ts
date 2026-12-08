import "server-only";
import { randomUUID } from "crypto";
import { getStore } from "@/lib/storage";
import { detectImageType, MAX_PHOTO_BYTES } from "@/lib/image-type";

const CONTENT_TYPES = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
} as const;

/**
 * Saves an uploaded photo to the private file store (see storage.ts) and returns its /uploads/...
 * URL. That route only serves it to authorized viewers (see upload-access.ts).
 *
 * Audit 2026-12 (UPL-01): the type is detected from the file's bytes (the name and the declared
 * type are not trusted) and the size is capped. Before, any file with any extension was stored.
 */
export async function saveUploadedFile(file: File): Promise<string> {
  if (file.size > MAX_PHOTO_BYTES) throw new Error("La foto es muy pesada: el máximo es 8 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = detectImageType(bytes);
  if (!ext) throw new Error("El archivo no es una foto válida (JPG, PNG, WEBP o GIF).");
  const filename = `${randomUUID()}.${ext}`;
  await getStore().put(filename, bytes, CONTENT_TYPES[ext]);
  return `/uploads/${filename}`;
}

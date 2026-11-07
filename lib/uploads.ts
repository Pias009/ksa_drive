import "server-only";
import fs from "node:fs/promises";
import path from "node:path";

export const UPLOAD_ROOT = process.env.VERCEL
  ? path.join("/tmp", "uploads")
  : path.join(process.cwd(), "uploads");
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

/** Save an uploaded image under uploads/<dir>/<name>.<ext>; returns the relative path. */
export async function saveImage(file: File, dir: string, name: string): Promise<string> {
  if (!(file instanceof File) || file.size === 0) throw new Error("Choose an image to upload.");
  if (file.size > MAX_BYTES) throw new Error("Image is larger than 5 MB.");
  const ext = TYPES[file.type];
  if (!ext) throw new Error("Upload a JPG, PNG or WebP image.");
  const rel = path.posix.join(dir, `${name}-${Date.now()}.${ext}`);
  const abs = resolveUpload(rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, Buffer.from(await file.arrayBuffer()));
  return rel;
}

export async function deleteUpload(rel: string | null | undefined) {
  if (!rel) return;
  try {
    await fs.unlink(resolveUpload(rel));
  } catch {}
}

/** Resolve a relative upload path safely (no escaping the uploads folder). */
export function resolveUpload(rel: string) {
  const abs = path.resolve(UPLOAD_ROOT, rel);
  if (!abs.startsWith(UPLOAD_ROOT + path.sep)) throw new Error("Bad path");
  return abs;
}

export const fileUrl = (rel: string) => `/api/files/${rel}`;

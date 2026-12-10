import "server-only";

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export function inspectImage(file: File) {
  if (!ALLOWED.has(file.type)) return "file_type" as const;
  if (file.size <= 0 || file.size > MAX_BYTES) return "file_size" as const;
  return null;
}

export async function storeImage(id: string, file: File, prefix = "patients") {
  const bytes = Buffer.from(await file.arrayBuffer());
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) {
    const { put } = await import("@vercel/blob");
    const blob = await put(`${prefix}/${id}`, bytes, {
      access: "private",
      contentType: file.type,
    });
    return { storage: "blob" as const, pathname: blob.pathname, contentType: file.type };
  }

  const dir = path.join(process.cwd(), "data", "uploads");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, id), bytes);
  return { storage: "local" as const, pathname: id, contentType: file.type };
}

export async function readStoredImage(storage: "blob" | "local", pathname: string, contentType: string) {
  if (storage === "blob") {
    const { get } = await import("@vercel/blob");
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return { stream: result.stream, contentType: result.blob.contentType || contentType };
  }

  try {
    const bytes = await readFile(path.join(process.cwd(), "data", "uploads", pathname));
    return { bytes, contentType };
  } catch {
    return null;
  }
}

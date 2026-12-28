import fs from "node:fs";
import path from "node:path";

export const ALLOWED_BUCKETS = new Set(["covers", "block-media", "log-evidences"]);
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

export function getStorageRoot(): string {
  const configured = process.env.STORAGE_DIR || "./storage";
  return path.resolve(process.cwd(), configured);
}

export function sanitizeSegment(seg: string): string {
  return seg.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/\.\.+/g, "_");
}

export function resolveStoragePath(bucket: string, relPath: string): string {
  if (!ALLOWED_BUCKETS.has(bucket)) {
    throw new Error("Bucket inválido.");
  }
  const root = path.resolve(getStorageRoot(), bucket);
  const normalizedRel = relPath.replace(/\\/g, "/").replace(/^\/+/, "");
  const fullPath = path.resolve(root, normalizedRel);
  if (fullPath !== root && !fullPath.startsWith(root + path.sep)) {
    throw new Error("Ruta de archivo no permitida.");
  }
  return fullPath;
}

export async function saveUploadedFile(
  bucket: string,
  folderPath: string,
  originalName: string,
  data: Buffer
): Promise<{ path: string; url: string; fileName: string; size: number }> {
  if (!ALLOWED_BUCKETS.has(bucket)) {
    throw new Error("Bucket inválido.");
  }
  if (data.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("El archivo supera el límite de 25 MB.");
  }

  const safeFolder = folderPath
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean)
    .map(sanitizeSegment)
    .join("/");

  const safeName = `${Date.now()}_${sanitizeSegment(originalName || "archivo")}`;
  const relPath = safeFolder ? `${safeFolder}/${safeName}` : safeName;
  const targetPath = resolveStoragePath(bucket, relPath);

  await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.promises.writeFile(targetPath, data);

  return {
    path: relPath,
    url: `/api/files/${bucket}/${relPath.split("/").map(encodeURIComponent).join("/")}`,
    fileName: originalName,
    size: data.byteLength,
  };
}

export async function readStoredFile(
  bucket: string,
  relPath: string
): Promise<Buffer | null> {
  const fullPath = resolveStoragePath(bucket, relPath);
  try {
    return await fs.promises.readFile(fullPath);
  } catch {
    return null;
  }
}

export function guessMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const map: Record<string, string> = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".pdf": "application/pdf",
    ".txt": "text/plain; charset=utf-8",
    ".csv": "text/csv; charset=utf-8",
    ".json": "application/json",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".zip": "application/zip",
  };
  return map[ext] || "application/octet-stream";
}

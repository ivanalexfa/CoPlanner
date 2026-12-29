import { NextResponse } from "next/server";
import { isProjectMember, requireUser } from "@/lib/auth";
import { ALLOWED_BUCKETS, guessMimeType, readStoredFile } from "@/lib/storage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ bucket: string; path: string[] }> }
) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const { bucket, path: segments } = await context.params;
  if (!ALLOWED_BUCKETS.has(bucket) || !segments?.length) {
    return NextResponse.json({ error: "Archivo no encontrado." }, { status: 404 });
  }

  const decoded = segments.map((s) => decodeURIComponent(s));
  if (bucket === "log-evidences") {
    const projectId = decoded[0];
    const ownerUserId = decoded[1];
    if (!projectId) {
      return NextResponse.json({ error: "Sin acceso a este archivo." }, { status: 403 });
    }
    if (projectId !== "general" && !(await isProjectMember(auth.user, projectId))) {
      return NextResponse.json({ error: "Sin acceso a este archivo." }, { status: 403 });
    }
    if (auth.user.system_role !== "admin" && ownerUserId !== auth.user.id) {
      return NextResponse.json({ error: "Sin acceso a este archivo." }, { status: 403 });
    }
  }

  try {
    const data = await readStoredFile(bucket, decoded.join("/"));
    if (!data) {
      return NextResponse.json({ error: "Archivo no encontrado." }, { status: 404 });
    }
    const filename = decoded[decoded.length - 1] || "archivo";
    const safeFilename = filename.replace(/[\r\n"\\/\u0000-\u001f\u007f]/g, "_");
    const mimeType = guessMimeType(filename);
    const safeInlineTypes = new Set([
      "image/png",
      "image/jpeg",
      "image/gif",
      "image/webp",
      "application/pdf",
      "text/plain; charset=utf-8",
    ]);
    const disposition = safeInlineTypes.has(mimeType) ? "inline" : "attachment";

    return new NextResponse(new Uint8Array(data), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `${disposition}; filename="${safeFilename}"`,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Ruta inválida." }, { status: 400 });
  }
}

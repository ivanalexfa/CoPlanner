import { NextResponse } from "next/server";
import { isProjectMember, requireUser } from "@/lib/auth";
import { ALLOWED_BUCKETS, saveUploadedFile } from "@/lib/storage";

export async function POST(request: Request) {
  const auth = await requireUser();
  if (auth.response) return auth.response;

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Formulario inválido." }, { status: 400 });
  }

  const file = formData.get("file");
  const bucket = String(formData.get("bucket") || "block-media");
  const folder = String(formData.get("folder") || "");

  if (!ALLOWED_BUCKETS.has(bucket)) {
    return NextResponse.json({ error: "Bucket inválido." }, { status: 400 });
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Falta el archivo a subir." }, { status: 400 });
  }

  if (bucket === "log-evidences") {
    const parts = folder.split("/").filter(Boolean);
    const projectId = parts[0];
    const ownerUserId = parts[1];
    if (!projectId) {
      return NextResponse.json(
        { error: "No tienes permiso para subir evidencias en este proyecto." },
        { status: 403 }
      );
    }
    if (projectId !== "general" && !(await isProjectMember(auth.user, projectId))) {
      return NextResponse.json(
        { error: "No tienes permiso para subir evidencias en este proyecto." },
        { status: 403 }
      );
    }
    if (auth.user.system_role !== "admin" && ownerUserId !== auth.user.id) {
      return NextResponse.json(
        { error: "Solo puedes subir evidencias a tu propia carpeta." },
        { status: 403 }
      );
    }
  }

  try {
    const arrayBuffer = await file.arrayBuffer();
    const saved = await saveUploadedFile(
      bucket,
      folder,
      file.name,
      Buffer.from(arrayBuffer)
    );
    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Error al guardar el archivo." },
      { status: 400 }
    );
  }
}

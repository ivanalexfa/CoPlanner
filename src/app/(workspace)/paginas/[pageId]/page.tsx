"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { apiFetch } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import BlockEditor from "@/components/editor/BlockEditor";
import { PAGE_COVER_PRESETS, resolvePageCover } from "@/lib/page-covers";
import type { PageRecord } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { CollapseSection, TactilePop } from "@/lib/motion/primitives";
import { DURATION, REDUCED_FADE, SPRING_PANEL } from "@/lib/motion/transitions";

const PAGE_ICONS = ["description", "article", "menu_book", "lightbulb", "rocket_launch", "checklist", "folder", "flag", "hub", "code"];
const SOLID_COVERS = PAGE_COVER_PRESETS.filter((p) => p.group === "solid");
const PATTERN_COVERS = PAGE_COVER_PRESETS.filter((p) => p.group === "pattern");

export default function DynamicPageView() {
  const params = useParams<{ pageId: string }>();
  const pageId = params.pageId;
  const router = useRouter();
  const reduced = useReducedMotion();
  const toast = useToast();
  const confirm = useConfirm();
  const { profile, isAdmin, pages, upsertPageLocal, removePageLocal, getPreviousRoute } =
    useWorkspace();

  const [page, setPage] = useState<PageRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [showIcons, setShowIcons] = useState(false);
  const [showCoverMenu, setShowCoverMenu] = useState(false);

  const loadPage = useCallback(async () => {
    setLoading(true);
    try {
      const { page: data } = await apiFetch<{ page: PageRecord }>(`/api/pages/${pageId}`);
      setPage(data);
    } catch {
      setPage(null);
    } finally {
      setLoading(false);
    }
  }, [pageId]);

  useEffect(() => {
    loadPage();
  }, [loadPage]);

  // Breadcrumbs recursivos infinitos
  const breadcrumbs = useMemo(() => {
    if (!page) return [];
    const map = new Map(pages.map((p) => [p.id, p]));
    const chain: PageRecord[] = [];
    let current: PageRecord | undefined = page;
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      visited.add(current.id);
      chain.unshift(current);
      current = current.parent_page_id ? map.get(current.parent_page_id) : undefined;
    }
    return chain;
  }, [page, pages]);

  const childPages = useMemo(
    () =>
      pages.filter(
        (p) => p.parent_page_id === pageId && p.entity_type === "document"
      ),
    [pages, pageId]
  );

  const updateMeta = async (patch: Partial<PageRecord>) => {
    if (!page) return;
    const next = { ...page, ...patch };
    setPage(next);
    upsertPageLocal(next);
    await apiFetch(`/api/pages/${page.id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }).catch(() => undefined);
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !page) return;
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("bucket", "covers");
      formData.append("folder", page.id);
      const saved = await apiFetch<{ url: string }>("/api/uploads", {
        method: "POST",
        body: formData,
      });
      await updateMeta({ cover_url: saved.url });
      toast.success("Portada actualizada");
    } catch (err) {
      toast.error("No se pudo subir la portada", (err as Error).message);
    }
  };

  const handleCreateSubpage = async () => {
    if (!page || !profile) return;
    try {
      const { page: data } = await apiFetch<{ page: PageRecord }>("/api/pages", {
        method: "POST",
        body: JSON.stringify({
          parent_page_id: page.id,
          scope: page.scope,
          project_id: page.project_id,
          entity_type: "document",
          title: "Nueva subpágina",
          icon: "description",
        }),
      });
      upsertPageLocal(data);
      router.push(`/paginas/${data.id}`);
    } catch (err) {
      toast.error("No se pudo crear la subpágina", (err as Error).message);
    }
  };

  const handleDeletePage = async () => {
    if (!page) return;
    const ok = await confirm({
      title: "Eliminar página",
      description: `Se eliminará "${page.title || "Sin título"}" y todas sus subpáginas. Esta acción no se puede deshacer.`,
      confirmLabel: "Eliminar página",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/pages/${page.id}`, { method: "DELETE" });

      // Recolectar subárbol eliminado para no volver a ninguna subpágina borrada
      const childrenMap = new Map<string, string[]>();
      for (const p of pages) {
        if (!p.parent_page_id) continue;
        const list = childrenMap.get(p.parent_page_id) || [];
        list.push(p.id);
        childrenMap.set(p.parent_page_id, list);
      }
      const excludePaths: string[] = [];
      const stack = [page.id];
      const visited = new Set<string>();
      while (stack.length > 0) {
        const id = stack.pop()!;
        if (visited.has(id)) continue;
        visited.add(id);
        excludePaths.push(`/paginas/${id}`);
        for (const childId of childrenMap.get(id) || []) {
          if (!visited.has(childId)) stack.push(childId);
        }
      }

      const parent = page.parent_page_id
        ? pages.find((p) => p.id === page.parent_page_id)
        : undefined;
      const fallback = parent
        ? parent.entity_type === "project" && parent.project_id
          ? `/proyectos/${parent.project_id}`
          : `/paginas/${parent.id}`
        : page.project_id
          ? `/proyectos/${page.project_id}`
          : isAdmin
            ? "/admin/dashboard"
            : "/mi-dia";

      const target = getPreviousRoute({ excludePaths, fallback });
      removePageLocal(page.id);
      toast.success("Página eliminada");
      router.replace(target);
    } catch (err) {
      toast.error("No se pudo eliminar la página", (err as Error).message);
    }
  };

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-16 text-xs font-mono-tech uppercase text-neutral-400">
        Cargando página…
      </div>
    );
  }

  if (!page) {
    return (
      <div className="max-w-2xl mx-auto px-6 py-16 text-center space-y-4">
        <AppIcon name="find_in_page" size={40} className="text-neutral-300" />
        <p className="text-sm font-semibold text-neutral-900 dark:text-white">
          Página no encontrada o sin permiso de acceso.
        </p>
        <button
          type="button"
          onClick={() =>
            router.replace(getPreviousRoute({ excludePaths: [`/paginas/${pageId}`] }))
          }
          className="btn-secondary"
        >
          Volver
        </button>
      </div>
    );
  }

  const resolvedCover = resolvePageCover(page.cover_url);

  return (
    <div className="min-h-[calc(100vh-4rem)] pb-24">
      {/* Portada */}
      <CollapseSection open={Boolean(resolvedCover)}>
        <div
          className="h-44 sm:h-52 w-full bg-neutral-200 dark:bg-[#1C2E29] relative overflow-hidden"
          style={resolvedCover?.kind === "style" ? resolvedCover.style : undefined}
        >
          {resolvedCover?.kind === "image" && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={resolvedCover.src} alt="Portada" className="w-full h-full object-cover" />
          )}
          <button
            type="button"
            onClick={() => updateMeta({ cover_url: null })}
            className="absolute bottom-3 right-4 px-2.5 py-1 rounded-sm bg-white/90 hover:bg-white text-[11px] font-medium text-neutral-800 border border-neutral-200 transition-[background-color] duration-150"
          >
            Quitar portada
          </button>
        </div>
      </CollapseSection>

      <div className="max-w-4xl mx-auto px-4 sm:px-8 pt-6 space-y-6">
        {/* Breadcrumbs */}
        <nav className="flex flex-wrap items-center gap-1 text-[11px] font-mono-tech text-neutral-500 dark:text-neutral-400">
          <span className="uppercase tracking-wider">
            {page.scope === "private"
              ? "Privado"
              : page.scope === "workspace"
                ? "Compartido"
                : "Proyecto"}
          </span>
          {breadcrumbs.map((crumb) => (
            <React.Fragment key={crumb.id}>
              <span>/</span>
              <Link
                href={
                  crumb.entity_type === "project" && crumb.project_id
                    ? `/proyectos/${crumb.project_id}`
                    : `/paginas/${crumb.id}`
                }
                className="hover:text-[#0F5C4D] dark:hover:text-emerald-400 truncate max-w-[160px]"
              >
                {crumb.title || "Sin título"}
              </Link>
            </React.Fragment>
          ))}
        </nav>

        {/* Controles rápidos de página */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setShowIcons((v) => !v);
              setShowCoverMenu(false);
            }}
            className="btn-ghost py-1 px-2 text-[11px]"
          >
            <AppIcon name={page.icon || "description"} size={16} />
            Cambiar ícono
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setShowCoverMenu((v) => !v);
                setShowIcons(false);
              }}
              className="btn-ghost py-1 px-2 text-[11px]"
              aria-expanded={showCoverMenu}
            >
              <AppIcon name="wallpaper" size={16} />
              Portada
            </button>

            <AnimatePresence>
              {showCoverMenu && (
                <m.div
                  key="cover-menu"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: -6 }}
                  animate={
                    reduced
                      ? { opacity: 1, transition: REDUCED_FADE }
                      : { opacity: 1, scale: 1, y: 0, transition: SPRING_PANEL }
                  }
                  exit={
                    reduced
                      ? { opacity: 0, transition: REDUCED_FADE }
                      : { opacity: 0, scale: 0.97, y: -4, transition: { duration: DURATION.exit, ease: "easeIn" } }
                  }
                  style={{ transformOrigin: "top left" }}
                  className="absolute left-0 top-full mt-1 z-30 w-60 card-flat p-3 shadow-lg space-y-3"
                >
                  <label className="btn-secondary w-full py-1.5 text-[11px] cursor-pointer">
                    <AppIcon name="upload" size={16} />
                    Subir imagen
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        handleCoverUpload(e);
                        setShowCoverMenu(false);
                      }}
                    />
                  </label>

                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Colores sólidos
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {SOLID_COVERS.map((preset) => {
                        const active = page.cover_url === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              updateMeta({ cover_url: preset.id });
                              setShowCoverMenu(false);
                            }}
                            style={preset.previewStyle ?? preset.style}
                            className={`h-7 border transition-[box-shadow] duration-150 ${
                              active
                                ? "border-[#0F5C4D] ring-1 ring-[#0F5C4D] dark:border-emerald-400 dark:ring-emerald-400"
                                : "border-neutral-200 dark:border-[#263D37] hover:ring-1 hover:ring-[#0F5C4D] dark:hover:ring-emerald-400"
                            }`}
                            title={preset.label}
                            aria-label={`Aplicar portada ${preset.label}`}
                          />
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-[10px] font-mono-tech uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                      Patrones corporativos
                    </span>
                    <div className="grid grid-cols-4 gap-1.5">
                      {PATTERN_COVERS.map((preset) => {
                        const active = page.cover_url === preset.id;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() => {
                              updateMeta({ cover_url: preset.id });
                              setShowCoverMenu(false);
                            }}
                            style={preset.previewStyle ?? preset.style}
                            className={`h-7 border transition-[box-shadow] duration-150 ${
                              active
                                ? "border-[#0F5C4D] ring-1 ring-[#0F5C4D] dark:border-emerald-400 dark:ring-emerald-400"
                                : "border-neutral-200 dark:border-[#263D37] hover:ring-1 hover:ring-[#0F5C4D] dark:hover:ring-emerald-400"
                            }`}
                            title={preset.label}
                            aria-label={`Aplicar portada ${preset.label}`}
                          />
                        );
                      })}
                    </div>
                  </div>
                </m.div>
              )}
            </AnimatePresence>
          </div>

          <button
            type="button"
            onClick={handleCreateSubpage}
            className="btn-ghost py-1 px-2 text-[11px]"
          >
            <AppIcon name="note_add" size={16} />
            Nueva subpágina
          </button>
          {page.entity_type === "document" && (
            <button
              type="button"
              onClick={handleDeletePage}
              className="btn-ghost py-1 px-2 text-[11px] hover:text-[#B91C1C] dark:hover:text-red-400 ml-auto"
            >
              <AppIcon name="delete" size={16} />
              Eliminar
            </button>
          )}
        </div>

        <CollapseSection open={showIcons}>
          <div className="card-flat p-2 inline-flex flex-wrap gap-1">
            {PAGE_ICONS.map((icon) => {
              const active = page.icon === icon;
              return (
                <button
                  key={icon}
                  type="button"
                  onClick={() => {
                    updateMeta({ icon });
                    setShowIcons(false);
                  }}
                  className={`w-8 h-8 rounded-sm flex items-center justify-center transition-[background-color,color] duration-150 hover:bg-neutral-100 dark:hover:bg-[#1C2E29] ${
                    active ? "bg-[#0F5C4D]/10 text-[#0F5C4D] dark:bg-emerald-950/50 dark:text-emerald-300" : "text-neutral-600 dark:text-neutral-300"
                  }`}
                >
                  <TactilePop active={active}>
                    <AppIcon name={icon} size={18} />
                  </TactilePop>
                </button>
              );
            })}
          </div>
        </CollapseSection>

        {/* Título editable */}
        <div className="flex items-start gap-3 pb-4 border-b border-neutral-200/80 dark:border-[#263D37]">
          <AppIcon name={page.icon || "description"} size={32} className="text-[#0F5C4D] dark:text-emerald-400 mt-1 shrink-0" />
          <input
            type="text"
            value={page.title}
            onChange={(e) => updateMeta({ title: e.target.value })}
            placeholder="Sin título"
            className="w-full bg-transparent border-0 p-0 text-3xl sm:text-4xl font-bold tracking-tight text-neutral-950 dark:text-white focus:ring-0"
          />
        </div>

        {/* Subpáginas hijas */}
        {childPages.length > 0 && (
          <div className="space-y-1.5">
            <span className="label-tech">Subpáginas</span>
            <div className="flex flex-wrap gap-2">
              {childPages.map((child) => (
                <Link
                  key={child.id}
                  href={`/paginas/${child.id}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-none border border-neutral-200 dark:border-[#263D37] hover:border-[#0F5C4D] bg-white dark:bg-[#14211E] text-xs font-medium text-neutral-800 dark:text-neutral-200"
                >
                  <AppIcon name={child.icon || "description"} size={16} className="text-[#0F5C4D] dark:text-emerald-400" />
                  {child.title || "Sin título"}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Editor por bloques */}
        <BlockEditor
          key={page.id}
          pageId={page.id}
          initialBlocks={page.blocks || []}
          hostScope={page.scope}
          hostProjectId={page.project_id}
        />
      </div>
    </div>
  );
}

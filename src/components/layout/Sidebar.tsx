"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { apiFetch } from "@/lib/api-client";
import CoPlannerLogo from "@/components/brand/CoPlannerLogo";
import { useWorkspace } from "./WorkspaceContext";
import { useToast } from "./ToastProvider";
import type { PageRecord, PageScope } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import { ActiveIndicator, CollapseSection } from "@/lib/motion/primitives";
import { REDUCED_FADE, SPRING_PANEL } from "@/lib/motion/transitions";

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenSearch: () => void;
}

function PageTreeItem({
  page,
  allPages,
  depth,
  onCreateChild,
  onCloseMobile,
}: {
  page: PageRecord;
  allPages: PageRecord[];
  depth: number;
  onCreateChild: (parent: PageRecord) => void;
  onCloseMobile: () => void;
}) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);
  const children = useMemo(
    () =>
      allPages.filter(
        (p) => p.parent_page_id === page.id && p.entity_type === "document"
      ),
    [allPages, page.id]
  );
  const href = `/paginas/${page.id}`;
  const active = pathname === href;

  return (
    <div>
      <div
        className={`group flex items-center gap-1 pr-1.5 py-1.5 text-[13px] transition ${
          active
            ? "bg-neutral-900/[0.08] dark:bg-white/[0.10] text-neutral-950 dark:text-white font-semibold"
            : "text-neutral-600 dark:text-neutral-300 hover:bg-neutral-900/[0.04] dark:hover:bg-white/[0.05] hover:text-neutral-950 dark:hover:text-white"
        }`}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className={`w-5 h-5 flex items-center justify-center rounded-sm text-neutral-400 hover:text-neutral-800 dark:hover:text-white ${
            children.length === 0 ? "opacity-30 group-hover:opacity-70" : ""
          }`}
          aria-label={expanded ? "Contraer subpáginas" : "Expandir subpáginas"}
        >
          <AppIcon
            name="chevron_right"
            size={15}
            className={`transition-transform duration-150 ${expanded ? "rotate-90" : ""}`}
          />
        </button>

        <Link
          href={href}
          onClick={onCloseMobile}
          className="flex-1 flex items-center gap-2 min-w-0 py-0.5"
        >
          <AppIcon name={page.icon || "description"} size={18} className="text-neutral-400 shrink-0" />
          <span className="truncate">{page.title || "Sin título"}</span>
        </Link>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            setExpanded(true);
            onCreateChild(page);
          }}
          className="opacity-0 group-hover:opacity-100 w-5 h-5 flex items-center justify-center rounded-sm hover:bg-neutral-200 dark:hover:bg-[#263D37] text-neutral-500"
          title="Crear subpágina"
          aria-label="Crear subpágina"
        >
          <AppIcon name="add" size={16} />
        </button>
      </div>

      <CollapseSection open={expanded && children.length > 0}>
        <div>
          {children.map((child) => (
            <PageTreeItem
              key={child.id}
              page={child}
              allPages={allPages}
              depth={depth + 1}
              onCreateChild={onCreateChild}
              onCloseMobile={onCloseMobile}
            />
          ))}
        </div>
      </CollapseSection>
    </div>
  );
}

export default function Sidebar({
  collapsed,
  mobileOpen,
  onToggleCollapse,
  onCloseMobile,
  onOpenSearch,
}: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const reduced = useReducedMotion();
  const toast = useToast();
  const { profile, isAdmin, projects, pages, upsertPageLocal } = useWorkspace();
  const [expandedProjects, setExpandedProjects] = useState<Record<string, boolean>>({});
  const [logoHovered, setLogoHovered] = useState(false);

  useEffect(() => {
    if (collapsed) setLogoHovered(false);
  }, [collapsed]);

  const workspaceRoots = useMemo(
    () =>
      pages.filter(
        (p) => p.scope === "workspace" && !p.parent_page_id && p.entity_type === "document"
      ),
    [pages]
  );

  const privateRoots = useMemo(
    () =>
      pages.filter(
        (p) =>
          p.scope === "private" &&
          p.owner_id === profile?.id &&
          !p.parent_page_id &&
          p.entity_type === "document"
      ),
    [pages, profile?.id]
  );

  const createPage = async (opts: {
    scope: PageScope;
    parentPageId?: string | null;
    projectId?: string | null;
  }) => {
    if (!profile) return;
    try {
      const { page: data } = await apiFetch<{ page: PageRecord }>("/api/pages", {
        method: "POST",
        body: JSON.stringify({
          parent_page_id: opts.parentPageId ?? null,
          scope: opts.scope,
          project_id: opts.projectId ?? null,
          entity_type: "document",
          title: "Nueva página",
          icon: "description",
        }),
      });
      upsertPageLocal(data);
      onCloseMobile();
      router.push(`/paginas/${data.id}`);
    } catch (err) {
      toast.error("No se pudo crear la página", (err as Error).message);
    }
  };

  const isActiveRoute = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  const navLinkCls = (href: string) =>
    `relative isolate flex items-center ${collapsed ? "justify-center px-0" : "gap-3 px-3"} py-2.5 text-sm font-medium transition-[background-color,color] duration-150 ${
      isActiveRoute(href)
        ? "bg-neutral-900/[0.09] dark:bg-white/[0.11] text-neutral-950 dark:text-white font-semibold"
        : "text-neutral-600 dark:text-neutral-300 hover:bg-neutral-900/[0.045] dark:hover:bg-white/[0.06] hover:text-neutral-950 dark:hover:text-white"
    }`;

  const renderNavRail = (href: string) =>
    isActiveRoute(href) ? <ActiveIndicator id="sidebar-active-rail" variant="rail" /> : null;

  const navIconCls = (href: string) =>
    isActiveRoute(href) ? "text-[#0F5C4D] dark:text-[#34D399]" : "";

  const content = (
    <div className="h-full flex flex-col bg-white dark:bg-[#14211E] border-r border-neutral-200 dark:border-[#263D37]">
      {/* Logo y colapso */}
      <div
        className={`h-16 flex items-center border-b border-neutral-200 dark:border-[#263D37] shrink-0 overflow-hidden [contain:layout_paint] ${
          collapsed ? "justify-center px-2" : "justify-between px-3"
        }`}
      >
        <Link
          href={isAdmin ? "/admin/dashboard" : "/mi-dia"}
          onClick={onCloseMobile}
          onMouseEnter={() => {
            if (!collapsed) setLogoHovered(true);
          }}
          onMouseLeave={() => setLogoHovered(false)}
          data-nav-logo
          data-no-press
          className="group flex items-center min-w-0"
        >
          <CoPlannerLogo
            animated={!collapsed}
            collapsed={collapsed || !logoHovered}
            speed="fast"
            height={collapsed ? 26 : 28}
          />
        </Link>
        {!collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden md:flex p-1.5 rounded-sm text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-[#1C2E29]"
            title="Contraer menú"
            aria-label="Contraer menú"
          >
            <AppIcon name="left_panel_close" size={20} />
          </button>
        )}
        <button
          type="button"
          onClick={onCloseMobile}
          className="md:hidden p-1.5 text-neutral-500"
          aria-label="Cerrar menú"
        >
          <AppIcon name="close" size={20} />
        </button>
      </div>

      {/* Accesos rápidos */}
      <div className="p-2 space-y-0.5 shrink-0">
        {collapsed && (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="hidden md:flex w-full items-center justify-center py-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-900/[0.045] dark:hover:bg-white/[0.06] transition mb-1"
            title="Expandir menú"
            aria-label="Expandir menú"
          >
            <AppIcon name="left_panel_open" size={20} />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenSearch();
          }}
          className={`w-full flex items-center ${
            collapsed ? "justify-center px-0" : "justify-between gap-2 px-2.5"
          } py-2 border border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715] hover:border-neutral-400 hover:bg-neutral-900/[0.03] dark:hover:bg-white/[0.04] text-[13px] text-neutral-500 transition mb-2`}
          title="Buscar (Ctrl+K)"
          aria-label="Buscar"
        >
          <span className="flex items-center gap-2 min-w-0">
            <AppIcon name="search" size={18} />
            {!collapsed && <span className="truncate">Buscar…</span>}
          </span>
          {!collapsed && (
            <kbd className="text-[11px] font-mono-tech text-neutral-400">Ctrl K</kbd>
          )}
        </button>

        {isAdmin ? (
          <>
            <Link
              href="/admin/dashboard"
              onClick={onCloseMobile}
              className={navLinkCls("/admin/dashboard")}
              title={collapsed ? "Dashboard" : undefined}
            >
              {renderNavRail("/admin/dashboard")}
              <AppIcon name="dashboard" size={20} className={navIconCls("/admin/dashboard")} />
              {!collapsed && <span className="truncate">Dashboard</span>}
            </Link>
            <Link
              href="/admin/calendario"
              onClick={onCloseMobile}
              className={navLinkCls("/admin/calendario")}
              title={collapsed ? "Calendario" : undefined}
            >
              {renderNavRail("/admin/calendario")}
              <AppIcon name="calendar_month" size={20} className={navIconCls("/admin/calendario")} />
              {!collapsed && <span className="truncate">Calendario</span>}
            </Link>
            <Link
              href="/mi-dia"
              onClick={onCloseMobile}
              className={navLinkCls("/mi-dia")}
              title={collapsed ? "Mi Día · Bitácora" : undefined}
            >
              {renderNavRail("/mi-dia")}
              <AppIcon name="today" size={20} className={navIconCls("/mi-dia")} />
              {!collapsed && <span className="truncate">Mi Día · Bitácora</span>}
            </Link>
            <Link
              href="/admin/usuarios"
              onClick={onCloseMobile}
              className={navLinkCls("/admin/usuarios")}
              title={collapsed ? "Usuarios y Roles" : undefined}
            >
              {renderNavRail("/admin/usuarios")}
              <AppIcon name="group" size={20} className={navIconCls("/admin/usuarios")} />
              {!collapsed && <span className="truncate">Usuarios y Roles</span>}
            </Link>
          </>
        ) : (
          <>
            <Link
              href="/mi-dia"
              onClick={onCloseMobile}
              className={navLinkCls("/mi-dia")}
              title={collapsed ? "Mi Día · Bitácora" : undefined}
            >
              {renderNavRail("/mi-dia")}
              <AppIcon name="today" size={20} className={navIconCls("/mi-dia")} />
              {!collapsed && <span className="truncate">Mi Día · Bitácora</span>}
            </Link>
            <Link
              href="/proyectos"
              onClick={onCloseMobile}
              className={navLinkCls("/proyectos")}
              title={collapsed ? "Mis Proyectos" : undefined}
            >
              {renderNavRail("/proyectos")}
              <AppIcon name="folder" size={20} className={navIconCls("/proyectos")} />
              {!collapsed && <span className="truncate">Mis Proyectos</span>}
            </Link>
          </>
        )}
      </div>

      {/* Árboles colapsables */}
      {!collapsed && (
        <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-5 mt-2">
          {/* Proyectos */}
          <section>
            <div className="flex items-center justify-between px-2 mb-1.5">
              <span className="text-[11px] font-medium font-mono-tech uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                Proyectos
              </span>
              <Link
                href={isAdmin ? "/admin/dashboard" : "/proyectos"}
                onClick={onCloseMobile}
                className="text-[11px] font-medium font-mono-tech uppercase tracking-wider text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 transition"
              >
                Ver todos
              </Link>
            </div>
            {projects.length === 0 ? (
              <p className="px-2 py-1 text-xs text-neutral-400">
                Sin proyectos asignados.
              </p>
            ) : (
              <div className="space-y-0.5">
                {projects.map((proj) => {
                  const isExp = Boolean(expandedProjects[proj.id]);
                  const childDocs = pages.filter(
                    (pg) =>
                      pg.project_id === proj.id &&
                      pg.entity_type === "document" &&
                      (pg.parent_page_id === proj.page_id || !pg.parent_page_id)
                  );
                  const active = pathname.startsWith(`/proyectos/${proj.id}`);
                  return (
                    <div key={proj.id}>
                      <div
                        className={`group flex items-center gap-1 px-1.5 py-1.5 text-[13px] transition ${
                          active
                            ? "bg-neutral-900/[0.08] dark:bg-white/[0.10] text-neutral-950 dark:text-white font-semibold"
                            : "text-neutral-700 dark:text-neutral-200 hover:bg-neutral-900/[0.04] dark:hover:bg-white/[0.05] hover:text-neutral-950 dark:hover:text-white"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedProjects((prev) => ({
                              ...prev,
                              [proj.id]: !prev[proj.id],
                            }))
                          }
                          className="w-5 h-5 flex items-center justify-center text-neutral-400 hover:text-neutral-800 dark:hover:text-white"
                          aria-label="Expandir páginas del proyecto"
                        >
                          <AppIcon
                            name="chevron_right"
                            size={15}
                            className={`transition-transform duration-150 ${isExp ? "rotate-90" : ""}`}
                          />
                        </button>
                        <Link
                          href={`/proyectos/${proj.id}`}
                          onClick={onCloseMobile}
                          className="flex-1 flex items-center gap-2 min-w-0 py-0.5"
                        >
                          <AppIcon name="folder" size={18} className="text-[#0F5C4D] dark:text-emerald-400 shrink-0" />
                          <span className="truncate">{proj.title}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setExpandedProjects((prev) => ({ ...prev, [proj.id]: true }));
                            createPage({
                              scope: "project",
                              parentPageId: proj.page_id,
                              projectId: proj.id,
                            });
                          }}
                          className="opacity-0 group-hover:opacity-100 w-5 h-5 flex items-center justify-center rounded-sm hover:bg-neutral-200 dark:hover:bg-[#263D37] text-neutral-500"
                          title="Nueva subpágina en proyecto"
                        >
                          <AppIcon name="add" size={16} />
                        </button>
                      </div>
                      <CollapseSection open={isExp}>
                        <div>
                          {childDocs.length === 0 ? (
                            <p className="pl-8 py-1 text-xs text-neutral-400">
                              Sin subpáginas
                            </p>
                          ) : (
                            childDocs.map((doc) => (
                              <PageTreeItem
                                key={doc.id}
                                page={doc}
                                allPages={pages}
                                depth={1}
                                onCreateChild={(parent) =>
                                  createPage({
                                    scope: "project",
                                    parentPageId: parent.id,
                                    projectId: proj.id,
                                  })
                                }
                                onCloseMobile={onCloseMobile}
                              />
                            ))
                          )}
                        </div>
                      </CollapseSection>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Espacio de trabajo compartido */}
          <section>
            <div className="flex items-center justify-between px-2 mb-1.5">
              <span className="text-[11px] font-medium font-mono-tech uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                Espacio compartido
              </span>
              <button
                type="button"
                onClick={() => createPage({ scope: "workspace" })}
                className="text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
                title="Nueva página compartida"
              >
                <AppIcon name="add" size={18} />
              </button>
            </div>
            {workspaceRoots.length === 0 ? (
              <button
                type="button"
                onClick={() => createPage({ scope: "workspace" })}
                className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 hover:bg-neutral-900/[0.04] dark:hover:bg-white/[0.05] transition text-left"
              >
                <AppIcon name="add" size={16} />
                Nueva página compartida
              </button>
            ) : (
              <div className="space-y-0.5">
                {workspaceRoots.map((pg) => (
                  <PageTreeItem
                    key={pg.id}
                    page={pg}
                    allPages={pages}
                    depth={0}
                    onCreateChild={(parent) =>
                      createPage({ scope: "workspace", parentPageId: parent.id })
                    }
                    onCloseMobile={onCloseMobile}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Privado */}
          <section>
            <div className="flex items-center justify-between px-2 mb-1.5">
              <span className="text-[11px] font-medium font-mono-tech uppercase tracking-widest text-neutral-500 dark:text-neutral-400">
                Privado
              </span>
              <button
                type="button"
                onClick={() => createPage({ scope: "private" })}
                className="text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400"
                title="Nueva página privada"
              >
                <AppIcon name="add" size={18} />
              </button>
            </div>
            {privateRoots.length === 0 ? (
              <button
                type="button"
                onClick={() => createPage({ scope: "private" })}
                className="w-full flex items-center gap-2 px-2 py-1.5 text-xs text-neutral-500 dark:text-neutral-400 hover:text-[#0F5C4D] dark:hover:text-emerald-400 hover:bg-neutral-900/[0.04] dark:hover:bg-white/[0.05] transition text-left"
              >
                <AppIcon name="add" size={16} />
                Nueva nota privada
              </button>
            ) : (
              <div className="space-y-0.5">
                {privateRoots.map((pg) => (
                  <PageTreeItem
                    key={pg.id}
                    page={pg}
                    allPages={pages}
                    depth={0}
                    onCreateChild={(parent) =>
                      createPage({ scope: "private", parentPageId: parent.id })
                    }
                    onCloseMobile={onCloseMobile}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`hidden md:block shrink-0 h-screen sticky top-0 z-30 overflow-hidden transition-[width] duration-150 ${
          collapsed ? "w-16" : "w-[268px]"
        }`}
      >
        {content}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="md:hidden fixed inset-0 z-[70] flex">
            <m.div
              key="mobile-drawer"
              initial={reduced ? { opacity: 0 } : { x: "-100%" }}
              animate={
                reduced
                  ? { opacity: 1, transition: REDUCED_FADE }
                  : { x: 0, transition: SPRING_PANEL }
              }
              exit={
                reduced
                  ? { opacity: 0, transition: REDUCED_FADE }
                  : { x: "-100%", transition: { duration: 0.16, ease: "easeIn" } }
              }
              className="relative z-10 w-72 max-w-[85vw] h-full shadow-xl"
            >
              {content}
            </m.div>
            <m.div
              key="mobile-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: reduced ? 0.15 : 0.18 } }}
              exit={{ opacity: 0, transition: { duration: 0.14 } }}
              className="fixed inset-0 bg-neutral-950/40"
              onClick={onCloseMobile}
              aria-hidden="true"
            />
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

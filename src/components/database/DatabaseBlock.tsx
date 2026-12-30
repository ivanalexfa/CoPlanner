"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "@/components/layout/WorkspaceContext";
import { useToast } from "@/components/layout/ToastProvider";
import { filterAndSortDatabaseRows, SELECT_COLOR_OPTIONS } from "@/lib/domain";
import { generateId } from "@/lib/utils";
import TableView from "./TableView";
import KanbanView from "./KanbanView";
import ListView from "./ListView";
import CalendarView from "./CalendarView";
import GalleryView from "./GalleryView";
import type {
  CustomDatabase,
  DatabaseFilterRule,
  DatabaseProperty,
  DatabaseRow,
  DatabaseSortRule,
  DatabaseView,
  DatabaseViewType,
  PageScope,
  PropertyType,
} from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";
import {
  ActiveIndicator,
  CollapseSection,
  TabPanelSlide,
} from "@/lib/motion/primitives";

const VIEW_META: { type: DatabaseViewType; label: string; icon: string }[] = [
  { type: "table", label: "Tabla", icon: "table_chart" },
  { type: "kanban", label: "Kanban", icon: "view_kanban" },
  { type: "list", label: "Lista", icon: "view_list" },
  { type: "calendar", label: "Calendario", icon: "calendar_month" },
  { type: "gallery", label: "Galería", icon: "grid_view" },
];

const PROPERTY_TYPES: { type: PropertyType; label: string }[] = [
  { type: "text", label: "Texto" },
  { type: "number", label: "Número" },
  { type: "select", label: "Selección" },
  { type: "multi_select", label: "Selección múltiple" },
  { type: "date", label: "Fecha" },
  { type: "checkbox", label: "Casilla" },
  { type: "person", label: "Usuario" },
  { type: "url", label: "URL" },
];

export async function createDefaultDatabase(opts: {
  pageId: string;
  ownerId: string;
  title?: string;
}): Promise<string | null> {
  try {
    const res = await apiFetch<{ id: string }>("/api/databases", {
      method: "POST",
      body: JSON.stringify({
        page_id: opts.pageId,
        title: opts.title || "Base de datos",
      }),
    });
    return res.id;
  } catch {
    return null;
  }
}

interface DatabaseBlockProps {
  databaseId: string;
  hostScope: PageScope;
  hostProjectId: string | null;
}

export default function DatabaseBlock({
  databaseId,
  hostScope,
  hostProjectId,
}: DatabaseBlockProps) {
  const router = useRouter();
  const toast = useToast();
  const { profile, profiles } = useWorkspace();

  const [db, setDb] = useState<CustomDatabase | null>(null);
  const [properties, setProperties] = useState<DatabaseProperty[]>([]);
  const [views, setViews] = useState<DatabaseView[]>([]);
  const [rows, setRows] = useState<DatabaseRow[]>([]);
  const [activeViewId, setActiveViewId] = useState<string>("");
  const [viewDirection, setViewDirection] = useState(0);
  const [loading, setLoading] = useState(true);

  const [showFilters, setShowFilters] = useState(false);
  const [showSorts, setShowSorts] = useState(false);
  const [showProps, setShowProps] = useState(false);

  const [newPropName, setNewPropName] = useState("");
  const [newPropType, setNewPropType] = useState<PropertyType>("text");
  const [newOptText, setNewOptText] = useState<Record<string, string>>({});

  const loadDatabase = useCallback(async () => {
    try {
      const data = await apiFetch<{
        database: CustomDatabase;
        properties: DatabaseProperty[];
        views: DatabaseView[];
        rows: DatabaseRow[];
      }>(`/api/databases/${databaseId}`);
      setDb(data.database);
      setProperties(data.properties || []);
      const list = data.views || [];
      setViews(list);
      setActiveViewId((prev) =>
        prev && list.some((v) => v.id === prev) ? prev : list[0]?.id || ""
      );
      setRows(data.rows || []);
    } catch {
      setDb(null);
    } finally {
      setLoading(false);
    }
  }, [databaseId]);

  useEffect(() => {
    loadDatabase();
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "database" && event.databaseId === databaseId) {
        loadDatabase();
      }
    });
    return () => unsub();
  }, [databaseId, loadDatabase]);

  const activeView = useMemo(
    () => views.find((v) => v.id === activeViewId) || views[0],
    [views, activeViewId]
  );

  const visibleRows = useMemo(() => {
    return filterAndSortDatabaseRows(
      rows,
      properties,
      activeView?.config?.filters ?? [],
      activeView?.config?.sorts ?? []
    );
  }, [rows, properties, activeView]);

  const updateViewConfig = async (patch: Partial<DatabaseView["config"]>) => {
    if (!activeView || !db) return;
    const nextConfig = { ...(activeView.config || {}), ...patch };
    setViews((prev) =>
      prev.map((v) => (v.id === activeView.id ? { ...v, config: nextConfig } : v))
    );
    await apiFetch(`/api/databases/${db.id}/views`, {
      method: "PATCH",
      body: JSON.stringify({ id: activeView.id, config: nextConfig }),
    }).catch(() => undefined);
  };

  const handleRenameDb = async (title: string) => {
    if (!db) return;
    setDb({ ...db, title });
    await apiFetch(`/api/databases/${db.id}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }).catch(() => undefined);
  };

  const handleAddRow = async (presetValues?: Record<string, unknown>, title?: string) => {
    if (!profile || !db) return;
    try {
      const { row } = await apiFetch<{ row: DatabaseRow }>(
        `/api/databases/${db.id}/rows`,
        {
          method: "POST",
          body: JSON.stringify({
            title: title || "Nuevo registro",
            values: presetValues || {},
            hostScope,
            hostProjectId,
          }),
        }
      );
      setRows((prev) => [...prev, row]);
    } catch (err) {
      toast.error("Error al crear registro", (err as Error).message);
    }
  };

  const handleUpdateRowTitle = async (rowId: string, title: string) => {
    if (!db) return;
    setRows((prev) => prev.map((r) => (r.id === rowId ? { ...r, title } : r)));
    await apiFetch(`/api/databases/${db.id}/rows`, {
      method: "PATCH",
      body: JSON.stringify({ id: rowId, title }),
    }).catch(() => undefined);
  };

  const handleUpdateRowValue = async (rowId: string, propertyId: string, value: unknown) => {
    if (!db) return;
    const target = rows.find((r) => r.id === rowId);
    if (!target) return;
    const nextValues = { ...(target.values || {}), [propertyId]: value };
    setRows((prev) =>
      prev.map((r) => (r.id === rowId ? { ...r, values: nextValues } : r))
    );
    await apiFetch(`/api/databases/${db.id}/rows`, {
      method: "PATCH",
      body: JSON.stringify({ id: rowId, values: nextValues }),
    }).catch(() => undefined);
  };

  const handleDeleteRow = async (rowId: string) => {
    if (!db) return;
    setRows((prev) => prev.filter((r) => r.id !== rowId));
    await apiFetch(`/api/databases/${db.id}/rows?id=${encodeURIComponent(rowId)}`, {
      method: "DELETE",
    }).catch(() => undefined);
  };

  const handleAddProperty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPropName.trim() || !db) return;
    const config =
      newPropType === "select" || newPropType === "multi_select"
        ? {
            options: [
              { id: generateId(), label: "Opción 1", color: "forest" },
              { id: generateId(), label: "Opción 2", color: "emerald" },
            ],
          }
        : {};
    try {
      const { property } = await apiFetch<{ property: DatabaseProperty }>(
        `/api/databases/${db.id}/properties`,
        {
          method: "POST",
          body: JSON.stringify({
            name: newPropName.trim(),
            type: newPropType,
            config,
            position: (properties.length + 1) * 1000,
          }),
        }
      );
      setProperties((prev) => [...prev, property]);
      setNewPropName("");
      toast.success("Propiedad creada", property.name);
    } catch (err) {
      toast.error("No se pudo añadir la columna", (err as Error).message);
    }
  };

  const handleDeleteProperty = async (propId: string) => {
    if (!db) return;
    await apiFetch(
      `/api/databases/${db.id}/properties?id=${encodeURIComponent(propId)}`,
      { method: "DELETE" }
    ).catch(() => undefined);
    setProperties((prev) => prev.filter((p) => p.id !== propId));
  };

  const handleAddOption = async (prop: DatabaseProperty) => {
    if (!db) return;
    const label = (newOptText[prop.id] || "").trim();
    if (!label) return;
    const current = prop.config?.options ?? [];
    const color = SELECT_COLOR_OPTIONS[current.length % SELECT_COLOR_OPTIONS.length].key;
    const nextOptions = [...current, { id: generateId(), label, color }];
    const nextConfig = { ...prop.config, options: nextOptions };
    setProperties((prev) =>
      prev.map((p) => (p.id === prop.id ? { ...p, config: nextConfig } : p))
    );
    setNewOptText((prev) => ({ ...prev, [prop.id]: "" }));
    await apiFetch(`/api/databases/${db.id}/properties`, {
      method: "PATCH",
      body: JSON.stringify({ id: prop.id, config: nextConfig }),
    }).catch(() => undefined);
  };

  const filters = activeView?.config?.filters ?? [];
  const sorts = activeView?.config?.sorts ?? [];

  if (loading) {
    return (
      <div className="card-flat p-6 text-xs font-mono-tech uppercase text-neutral-400">
        Cargando base de datos…
      </div>
    );
  }

  if (!db) {
    return (
      <div className="card-flat p-4 text-xs text-neutral-400">
        Base de datos no disponible.
      </div>
    );
  }

  const viewProps = {
    properties,
    rows: visibleRows,
    profiles,
    groupByPropertyId: activeView?.config?.groupByPropertyId,
    datePropertyId: activeView?.config?.datePropertyId,
    onUpdateRowTitle: handleUpdateRowTitle,
    onUpdateRowValue: handleUpdateRowValue,
    onAddRow: handleAddRow,
    onDeleteRow: handleDeleteRow,
    onOpenRow: (row: DatabaseRow) => router.push(`/paginas/${row.page_id}`),
  };

  return (
    <div className="card-flat overflow-hidden w-full my-2">
      {/* Cabecera de DB */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#14211E]">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <AppIcon name="table_chart" size={18} className="text-[#0F5C4D] dark:text-emerald-400" />
          <input
            type="text"
            value={db.title}
            onChange={(e) => handleRenameDb(e.target.value)}
            className="bg-transparent border-0 p-0 text-sm font-bold text-neutral-950 dark:text-white focus:ring-0 min-w-[140px] flex-1"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setShowFilters((v) => !v);
              setShowSorts(false);
              setShowProps(false);
            }}
            className={`btn-ghost py-1 px-2 text-[11px] ${
              filters.length ? "text-[#0F5C4D] dark:text-emerald-400 font-semibold" : ""
            }`}
          >
            <AppIcon name="filter_list" size={16} />
            Filtrar{filters.length ? ` (${filters.length})` : ""}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowSorts((v) => !v);
              setShowFilters(false);
              setShowProps(false);
            }}
            className={`btn-ghost py-1 px-2 text-[11px] ${
              sorts.length ? "text-[#0F5C4D] dark:text-emerald-400 font-semibold" : ""
            }`}
          >
            <AppIcon name="sort" size={16} />
            Ordenar{sorts.length ? ` (${sorts.length})` : ""}
          </button>
          <button
            type="button"
            onClick={() => {
              setShowProps((v) => !v);
              setShowFilters(false);
              setShowSorts(false);
            }}
            className="btn-ghost py-1 px-2 text-[11px]"
          >
            <AppIcon name="view_column" size={16} />
            Propiedades
          </button>
          <button
            type="button"
            onClick={() => handleAddRow()}
            className="btn-primary py-1 px-2.5 text-[11px]"
          >
            <AppIcon name="add" size={14} />
            Nuevo
          </button>
        </div>
      </div>

      {/* Pestañas de las 5 vistas */}
      <div className="px-4 flex items-center gap-4 overflow-x-auto border-t border-neutral-100 dark:border-[#263D37] bg-neutral-50/60 dark:bg-[#0E1715]/40">
        {views.map((view, idx) => {
          const meta = VIEW_META.find((m) => m.type === view.type);
          const isActive = view.id === activeView?.id;
          return (
            <button
              key={view.id}
              type="button"
              onClick={() => {
                const prevIdx = views.findIndex((v) => v.id === activeView?.id);
                setViewDirection(idx >= prevIdx ? 1 : -1);
                setActiveViewId(view.id);
              }}
              className={`relative py-2 inline-flex items-center gap-1.5 text-[11px] font-mono-tech uppercase tracking-wider transition-[color] duration-150 shrink-0 ${
                isActive
                  ? "text-[#0F5C4D] dark:text-emerald-300 font-semibold"
                  : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
              }`}
            >
              <AppIcon name={meta?.icon || "table_chart"} size={16} />
              {view.name}
              {isActive && (
                <ActiveIndicator id={`db-view-${db.id}`} variant="underline" />
              )}
            </button>
          );
        })}
      </div>

      {/* Panel Filtros */}
      <CollapseSection open={showFilters}>
        <div className="px-4 py-3 border-t border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715]/60 space-y-2">
          {filters.map((rule) => (
            <div key={rule.id} className="flex flex-wrap items-center gap-2">
              <select
                value={rule.propertyId}
                onChange={(e) =>
                  updateViewConfig({
                    filters: filters.map((f) =>
                      f.id === rule.id ? { ...f, propertyId: e.target.value } : f
                    ),
                  })
                }
                className="input-field py-1 text-xs w-40"
              >
                <option value="_title">Título</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={rule.operator}
                onChange={(e) =>
                  updateViewConfig({
                    filters: filters.map((f) =>
                      f.id === rule.id
                        ? { ...f, operator: e.target.value as DatabaseFilterRule["operator"] }
                        : f
                    ),
                  })
                }
                className="input-field py-1 text-xs w-36"
              >
                <option value="contains">Contiene</option>
                <option value="equals">Igual a</option>
                <option value="not_equals">Distinto de</option>
                <option value="is_empty">Está vacío</option>
                <option value="is_not_empty">No está vacío</option>
                <option value="gt">Mayor que</option>
                <option value="lt">Menor que</option>
              </select>
              {rule.operator !== "is_empty" && rule.operator !== "is_not_empty" && (
                <input
                  type="text"
                  value={rule.value}
                  onChange={(e) =>
                    updateViewConfig({
                      filters: filters.map((f) =>
                        f.id === rule.id ? { ...f, value: e.target.value } : f
                      ),
                    })
                  }
                  placeholder="Valor…"
                  className="input-field py-1 text-xs flex-1 min-w-[120px]"
                />
              )}
              <button
                type="button"
                onClick={() =>
                  updateViewConfig({ filters: filters.filter((f) => f.id !== rule.id) })
                }
                className="text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400"
              >
                <AppIcon name="close" size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              updateViewConfig({
                filters: [
                  ...filters,
                  { id: generateId(), propertyId: "_title", operator: "contains", value: "" },
                ],
              })
            }
            className="btn-secondary py-1 px-2 text-[11px]"
          >
            + Añadir filtro
          </button>
        </div>
      </CollapseSection>

      {/* Panel Ordenamiento */}
      <CollapseSection open={showSorts}>
        <div className="px-4 py-3 border-t border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715]/60 space-y-2">
          {sorts.map((sort, idx) => (
            <div key={`${sort.propertyId}-${idx}`} className="flex flex-wrap items-center gap-2">
              <select
                value={sort.propertyId}
                onChange={(e) => {
                  const next = [...sorts];
                  next[idx] = { ...sort, propertyId: e.target.value };
                  updateViewConfig({ sorts: next });
                }}
                className="input-field py-1 text-xs w-44"
              >
                <option value="_title">Título</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <select
                value={sort.direction}
                onChange={(e) => {
                  const next = [...sorts];
                  next[idx] = {
                    ...sort,
                    direction: e.target.value as DatabaseSortRule["direction"],
                  };
                  updateViewConfig({ sorts: next });
                }}
                className="input-field py-1 text-xs w-36"
              >
                <option value="asc">Ascendente</option>
                <option value="desc">Descendente</option>
              </select>
              <button
                type="button"
                onClick={() =>
                  updateViewConfig({ sorts: sorts.filter((_, i) => i !== idx) })
                }
                className="text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400"
              >
                <AppIcon name="close" size={16} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              updateViewConfig({
                sorts: [...sorts, { propertyId: "_title", direction: "asc" }],
              })
            }
            className="btn-secondary py-1 px-2 text-[11px]"
          >
            + Añadir orden
          </button>
        </div>
      </CollapseSection>

      {/* Panel Propiedades */}
      <CollapseSection open={showProps}>
        <div className="px-4 py-3 border-t border-neutral-200 dark:border-[#263D37] bg-neutral-50 dark:bg-[#0E1715]/60 space-y-3">
          <div className="space-y-2">
            {properties.map((p) => (
              <div key={p.id} className="card-flat p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-neutral-900 dark:text-white">
                      {p.name}
                    </span>
                    <span className="text-[10px] font-mono-tech uppercase text-neutral-400">
                      {PROPERTY_TYPES.find((pt) => pt.type === p.type)?.label || p.type}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteProperty(p.id)}
                    className="text-neutral-400 hover:text-[#B91C1C] dark:hover:text-red-400"
                    title="Eliminar propiedad"
                  >
                    <AppIcon name="delete" size={16} />
                  </button>
                </div>
                {(p.type === "select" || p.type === "multi_select") && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(p.config?.options ?? []).map((o) => (
                      <span
                        key={o.id}
                        className="text-[10px] px-1.5 py-0.5 rounded-sm bg-neutral-100 dark:bg-[#1C2E29] text-neutral-700 dark:text-neutral-200"
                      >
                        {o.label}
                      </span>
                    ))}
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={newOptText[p.id] || ""}
                        onChange={(e) =>
                          setNewOptText((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder="Nueva opción…"
                        className="input-field py-0.5 px-2 text-[11px] w-28"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddOption(p)}
                        className="btn-secondary py-0.5 px-2 text-[10px]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleAddProperty} className="flex flex-wrap items-center gap-2 pt-1">
            <input
              type="text"
              required
              value={newPropName}
              onChange={(e) => setNewPropName(e.target.value)}
              placeholder="Nombre de nueva columna…"
              className="input-field py-1.5 text-xs flex-1 min-w-[160px]"
            />
            <select
              value={newPropType}
              onChange={(e) => setNewPropType(e.target.value as PropertyType)}
              className="input-field py-1.5 text-xs w-44"
            >
              {PROPERTY_TYPES.map((pt) => (
                <option key={pt.type} value={pt.type}>
                  {pt.label}
                </option>
              ))}
            </select>
            <button type="submit" className="btn-primary py-1.5 text-[11px]">
              Añadir columna
            </button>
          </form>
        </div>
      </CollapseSection>

      {/* Renderizado de la vista activa */}
      <TabPanelSlide
        panelKey={activeView?.id || "default"}
        direction={viewDirection}
      >
        {activeView?.type === "kanban" ? (
          <KanbanView {...viewProps} />
        ) : activeView?.type === "list" ? (
          <ListView {...viewProps} />
        ) : activeView?.type === "calendar" ? (
          <CalendarView {...viewProps} />
        ) : activeView?.type === "gallery" ? (
          <GalleryView {...viewProps} />
        ) : (
          <TableView {...viewProps} />
        )}
      </TabPanelSlide>
    </div>
  );
}

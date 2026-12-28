"use client";

import React, {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import type { PageRecord, Profile, Project } from "@/types/database";

interface PreviousRouteOptions {
  excludePaths?: string[];
  fallback?: string;
}

interface WorkspaceContextValue {
  profile: Profile | null;
  isAdmin: boolean;
  projects: Project[];
  pages: PageRecord[];
  profiles: Profile[];
  loading: boolean;
  saveState: "idle" | "saving" | "saved" | "error";
  setSaveState: (state: "idle" | "saving" | "saved" | "error") => void;
  refreshWorkspace: () => Promise<void>;
  upsertPageLocal: (page: PageRecord) => void;
  removePageLocal: (pageId: string) => void;
  getPreviousRoute: (opts?: PreviousRouteOptions) => string;
  replaceCurrentRoute: (nextUrl: string) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const MAX_HISTORY_ENTRIES = 50;

function extractPathname(url: string): string {
  const qIndex = url.indexOf("?");
  return qIndex === -1 ? url : url.slice(0, qIndex);
}

function collectPageSubtreeIds(pages: PageRecord[], rootId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const p of pages) {
    if (!p.parent_page_id) continue;
    const list = childrenByParent.get(p.parent_page_id) || [];
    list.push(p.id);
    childrenByParent.set(p.parent_page_id, list);
  }
  const result = new Set<string>();
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    if (result.has(id)) continue;
    result.add(id);
    const children = childrenByParent.get(id);
    if (children) {
      for (const childId of children) {
        if (!result.has(childId)) stack.push(childId);
      }
    }
  }
  return result;
}

function RouteHistoryTracker({ onRoute }: { onRoute: (route: string) => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();

  useEffect(() => {
    if (!pathname) return;
    onRoute(search ? `${pathname}?${search}` : pathname);
  }, [pathname, search, onRoute]);

  return null;
}

function toLightPage(row: Record<string, unknown>): PageRecord {
  return {
    ...(row as Omit<PageRecord, "blocks" | "cover_url">),
    cover_url: (row.cover_url as string | null) ?? null,
    blocks: [],
  };
}

export function WorkspaceProvider({
  initialProfile,
  children,
}: {
  initialProfile: Profile;
  children: React.ReactNode;
}) {
  const [profile] = useState<Profile>(initialProfile);
  const [projects, setProjects] = useState<Project[]>([]);
  const [pages, setPages] = useState<PageRecord[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const historyRef = useRef<string[]>([]);

  const isAdmin = profile.system_role === "admin";
  const defaultHome = isAdmin ? "/admin/dashboard" : "/mi-dia";

  const recordRoute = useCallback((route: string) => {
    const stack = historyRef.current;
    const nextPath = extractPathname(route);
    const last = stack[stack.length - 1];
    if (last === route) return;
    if (last && extractPathname(last) === nextPath) {
      // Misma pantalla, solo cambió el query param (ej. ?tab=... o ?mode=...)
      stack[stack.length - 1] = route;
      return;
    }
    stack.push(route);
    if (stack.length > MAX_HISTORY_ENTRIES) {
      stack.splice(0, stack.length - MAX_HISTORY_ENTRIES);
    }
  }, []);

  const replaceCurrentRoute = useCallback((nextUrl: string) => {
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", nextUrl);
    }
    const stack = historyRef.current;
    const nextPath = extractPathname(nextUrl);
    const last = stack[stack.length - 1];
    if (last && extractPathname(last) === nextPath) {
      stack[stack.length - 1] = nextUrl;
    } else {
      stack.push(nextUrl);
    }
  }, []);

  const pruneHistoryPaths = useCallback((excludePaths: Iterable<string>) => {
    const excluded = new Set(excludePaths);
    if (excluded.size === 0) return;
    historyRef.current = historyRef.current.filter(
      (entry) => !excluded.has(extractPathname(entry))
    );
  }, []);

  const getPreviousRoute = useCallback(
    (opts?: PreviousRouteOptions) => {
      const currentPath =
        typeof window !== "undefined" ? window.location.pathname : "";
      const excluded = new Set(opts?.excludePaths || []);
      const stack = historyRef.current;
      for (let i = stack.length - 1; i >= 0; i--) {
        const entry = stack[i];
        const entryPath = extractPathname(entry);
        if (entryPath === currentPath) continue;
        if (excluded.has(entryPath)) continue;
        return entry;
      }
      return opts?.fallback || defaultHome;
    },
    [defaultHome]
  );

  const refreshWorkspace = useCallback(async () => {
    try {
      const data = await apiFetch<{
        projects: Project[];
        pages: PageRecord[];
        profiles: Profile[];
      }>("/api/workspace");
      setProjects(data.projects || []);
      setPages(data.pages || []);
      setProfiles(data.profiles || []);
    } catch {
      // handled by auth redirects if needed
    } finally {
      setLoading(false);
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = setTimeout(() => {
      refreshWorkspace();
    }, 300);
  }, [refreshWorkspace]);

  useEffect(() => {
    refreshWorkspace();
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "projects") {
        scheduleRefresh();
        return;
      }
      if (event.channel === "pages") {
        if (event.eventType === "DELETE" && event.pageId) {
          const deletedId = event.pageId;
          setPages((prev) => {
            const removed = collectPageSubtreeIds(prev, deletedId);
            pruneHistoryPaths(Array.from(removed, (id) => `/paginas/${id}`));
            return prev.filter((p) => !removed.has(p.id));
          });
          return;
        }
        const row = event.payload as Partial<PageRecord & { blocksOnly?: boolean }> | undefined;
        if (!row?.id || row.blocksOnly) return;

        if (row.is_archived) {
          setPages((prev) => prev.filter((p) => p.id !== row.id));
          return;
        }
        if (event.eventType === "INSERT") {
          scheduleRefresh();
          return;
        }
        setPages((prev) => {
          const idx = prev.findIndex((p) => p.id === row.id);
          if (idx === -1) return prev;
          const current = prev[idx];
          const next = [...prev];
          next[idx] = {
            ...current,
            title: row.title ?? current.title,
            icon: row.icon ?? current.icon,
            parent_page_id:
              row.parent_page_id !== undefined ? row.parent_page_id : current.parent_page_id,
            scope: row.scope ?? current.scope,
            project_id: row.project_id !== undefined ? row.project_id : current.project_id,
            position: row.position ?? current.position,
            is_archived: row.is_archived ?? current.is_archived,
          };
          return next;
        });
      }
    });

    return () => {
      if (refreshTimerRef.current) clearTimeout(refreshTimerRef.current);
      unsub();
    };
  }, [refreshWorkspace, scheduleRefresh, pruneHistoryPaths]);

  const upsertPageLocal = useCallback((page: PageRecord) => {
    setPages((prev) => {
      const idx = prev.findIndex((p) => p.id === page.id);
      if (idx === -1) return [...prev, toLightPage(page as unknown as Record<string, unknown>)];
      const next = [...prev];
      next[idx] = {
        ...next[idx],
        ...toLightPage(page as unknown as Record<string, unknown>),
      };
      return next;
    });
  }, []);

  const removePageLocal = useCallback(
    (pageId: string) => {
      setPages((prev) => {
        const removed = collectPageSubtreeIds(prev, pageId);
        pruneHistoryPaths(Array.from(removed, (id) => `/paginas/${id}`));
        return prev.filter((p) => !removed.has(p.id));
      });
    },
    [pruneHistoryPaths]
  );

  return (
    <WorkspaceContext.Provider
      value={{
        profile,
        isAdmin,
        projects,
        pages,
        profiles,
        loading,
        saveState,
        setSaveState,
        refreshWorkspace,
        upsertPageLocal,
        removePageLocal,
        getPreviousRoute,
        replaceCurrentRoute,
      }}
    >
      <Suspense fallback={null}>
        <RouteHistoryTracker onRoute={recordRoute} />
      </Suspense>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace debe usarse dentro de WorkspaceProvider");
  }
  return ctx;
}

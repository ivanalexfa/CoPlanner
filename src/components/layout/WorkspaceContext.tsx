"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import type { PageRecord, Profile, Project } from "@/types/database";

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
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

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
          setPages((prev) =>
            prev.filter((p) => p.id !== event.pageId && p.parent_page_id !== event.pageId)
          );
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
  }, [refreshWorkspace, scheduleRefresh]);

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

  const removePageLocal = useCallback((pageId: string) => {
    setPages((prev) => prev.filter((p) => p.id !== pageId && p.parent_page_id !== pageId));
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        profile,
        isAdmin: profile.system_role === "admin",
        projects,
        pages,
        profiles,
        loading,
        saveState,
        setSaveState,
        refreshWorkspace,
        upsertPageLocal,
        removePageLocal,
      }}
    >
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

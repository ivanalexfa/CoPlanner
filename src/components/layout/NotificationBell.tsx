"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiFetch, subscribeRealtime } from "@/lib/api-client";
import { useWorkspace } from "./WorkspaceContext";
import { formatDateTime, getTodayISO } from "@/lib/utils";
import type { NotificationRecord } from "@/types/database";
import AppIcon from "@/components/ui/AppIcon";

export default function NotificationBell() {
  const { profile } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [pendingToday, setPendingToday] = useState(0);
  const panelRef = useRef<HTMLDivElement>(null);

  const loadNotifications = useCallback(async () => {
    if (!profile) return;
    try {
      const data = await apiFetch<{
        notifications: NotificationRecord[];
        pendingToday: number;
      }>(`/api/notifications?today=${encodeURIComponent(getTodayISO())}`);
      setItems(data.notifications || []);
      setPendingToday(data.pendingToday || 0);
    } catch {
      // ignore transient error
    }
  }, [profile]);

  useEffect(() => {
    loadNotifications();
    if (!profile) return;
    const unsub = subscribeRealtime((event) => {
      if (event.channel === "notifications" && event.userId === profile.id) {
        loadNotifications();
      }
    });
    return () => unsub();
  }, [profile, loadNotifications]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  const unreadCount = items.filter((n) => !n.is_read).length + (pendingToday > 0 ? 1 : 0);

  const markAllRead = async () => {
    if (!profile) return;
    await apiFetch("/api/notifications", { method: "PATCH" });
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const markAsRead = (id: string) => {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
    );
    apiFetch("/api/notifications", {
      method: "PATCH",
      body: JSON.stringify({ id }),
    }).catch(() => undefined);
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`relative p-2 rounded-sm transition ${
          open
            ? "bg-neutral-100 dark:bg-[#1C2E29] text-neutral-950 dark:text-white"
            : "text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-[#1C2E29]"
        }`}
        aria-label="Notificaciones"
        aria-expanded={open}
      >
        <AppIcon name="notifications" size={20} />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 bg-[#0F5C4D] dark:bg-emerald-500 text-white dark:text-neutral-950 text-[10px] font-semibold leading-4 text-center font-mono-tech">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute right-4 sm:right-0 top-14 sm:top-full sm:mt-2 w-[calc(100vw-2rem)] sm:w-96 card-flat shadow-lg z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-neutral-200 dark:border-[#263D37]">
            <span className="text-[11px] font-mono-tech font-semibold uppercase tracking-widest text-neutral-700 dark:text-neutral-200">
              Notificaciones
            </span>
            {items.some((n) => !n.is_read) && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-[11px] text-[#0F5C4D] dark:text-emerald-400 hover:underline font-medium"
              >
                Marcar todo leído
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-neutral-100 dark:divide-[#263D37]">
            {pendingToday > 0 && (
              <Link
                href="/mi-dia"
                onClick={() => setOpen(false)}
                className="flex items-start gap-3 px-4 py-3 bg-[#0F5C4D]/5 hover:bg-[#0F5C4D]/10 transition"
              >
                <AppIcon name="today" size={18} className="text-[#0F5C4D] dark:text-emerald-400 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                    Bitácora del día pendiente
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-300 mt-0.5">
                    Tienes {pendingToday} entregable{pendingToday > 1 ? "s" : ""} sin reportar hoy.
                  </p>
                </div>
              </Link>
            )}

            {items.length === 0 && pendingToday === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-neutral-400">
                No tienes notificaciones por ahora.
              </div>
            ) : (
              items.map((n) => (
                <Link
                  key={n.id}
                  href={n.link_url || "/mi-dia"}
                  onClick={() => {
                    if (!n.is_read) markAsRead(n.id);
                    setOpen(false);
                  }}
                  className={`block px-4 py-3 hover:bg-neutral-50 dark:hover:bg-[#1C2E29] transition ${
                    !n.is_read ? "bg-[#0F5C4D]/[0.03]" : ""
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      {!n.is_read && (
                        <span className="inline-block w-1.5 h-1.5 bg-[#0F5C4D] dark:bg-emerald-400 mr-1.5 align-middle" />
                      )}
                      {n.title}
                    </p>
                    <span className="text-[10px] font-mono-tech text-neutral-500 dark:text-neutral-400 shrink-0">
                      {formatDateTime(n.created_at)}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-snug">
                    {n.body}
                  </p>
                </Link>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

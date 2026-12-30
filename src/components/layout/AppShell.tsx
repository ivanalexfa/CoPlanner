"use client";

import React, { useEffect, useState } from "react";
import { MotionProvider } from "@/lib/motion/primitives";
import { ToastProvider } from "./ToastProvider";
import { ConfirmProvider } from "@/components/ui/ConfirmDialog";
import { WorkspaceProvider } from "./WorkspaceContext";
import Sidebar from "./Sidebar";
import TopBar from "./TopBar";
import CommandPalette from "./CommandPalette";
import type { Profile } from "@/types/database";

export default function AppShell({
  initialProfile,
  children,
}: {
  initialProfile: Profile;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <MotionProvider>
      <ToastProvider>
        <ConfirmProvider>
          <WorkspaceProvider initialProfile={initialProfile}>
            <div className="min-h-screen flex bg-[#FAFBF9] dark:bg-[#0E1715]">
              <Sidebar
                collapsed={collapsed}
                mobileOpen={mobileOpen}
                onToggleCollapse={() => setCollapsed((v) => !v)}
                onCloseMobile={() => setMobileOpen(false)}
                onOpenSearch={() => setSearchOpen(true)}
              />
              <div className="flex-1 min-w-0 flex flex-col">
                <TopBar onOpenMobileMenu={() => setMobileOpen(true)} />
                <main className="flex-1 min-w-0">{children}</main>
              </div>
            </div>
            <CommandPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
          </WorkspaceProvider>
        </ConfirmProvider>
      </ToastProvider>
    </MotionProvider>
  );
}

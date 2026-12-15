"use client";

import { useEffect, useState, type ReactNode } from "react";

import Sidebar, { MobileSidebar } from "./Sidebar";
import type { Profile, Role } from "@/app/lib/types";
import { canUseSocietyWorkspace } from "@/app/lib/types";
import GlobalLoadingIndicator from "@/app/components/ui/GlobalLoadingIndicator";
import { getCachedProfile, readCachedProfile } from "@/app/lib/profileCache";

/**
 * Shared chrome for every signed-in page.
 *
 * The profile is fetched once here so the navbar and the admin-only navigation
 * can show the real signed-in user instead of placeholder text.
 */
export default function AppShell({
  children,
  fullBleed = false,
}: {
  children: ReactNode;
  fullBleed?: boolean;
}) {
  const [user, setUser] = useState<Profile | null>(() => readCachedProfile());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      const profile = await getCachedProfile();
      if (!cancelled) {
        setUser(profile);
      }
    }

    loadProfile();

    const refreshProfile = () => {
      getCachedProfile(true).then((profile) => {
        if (!cancelled) {
          setUser(profile);
        }
      });
    };

    window.addEventListener("societyai:profile-changed", refreshProfile);

    return () => {
      cancelled = true;
      window.removeEventListener("societyai:profile-changed", refreshProfile);
    };
  }, []);

  const societyRole = user?.activeSociety?.role;
  const canAdmin = canUseSocietyWorkspace(societyRole);
  const isPlatformAdmin = user?.platformAdmin ?? false;
  const sidebarRole: Role | undefined = user
    ? canAdmin
      ? "admin"
      : "resident"
    : undefined;

  return (
    <div className="mobile-app-shell flex h-dvh flex-col overflow-hidden bg-background selection:bg-primary/20">
      <GlobalLoadingIndicator />

      <button
        type="button"
        onClick={() => setMobileMenuOpen(true)}
        aria-label="Open navigation"
        className="fixed left-3 top-3 z-40 flex h-9 w-9 items-center justify-center rounded-[10px] border border-border/80 bg-card text-muted-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground lg:hidden"
      >
        <span className="text-xs font-bold">☰</span>
      </button>

      <MobileSidebar
        user={user}
        role={sidebarRole}
        isPlatformAdmin={isPlatformAdmin}
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-h-0 flex-1 justify-center">
        <Sidebar role={sidebarRole} user={user} isPlatformAdmin={isPlatformAdmin} />

        <main
          className={
            fullBleed
              ? "h-full min-h-0 min-w-0 flex-1 overflow-hidden"
              : "min-h-0 min-w-0 w-full max-w-[1600px] flex-1 overflow-y-auto overscroll-contain px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10"
          }
        >
          {children}
        </main>
      </div>
    </div>
  );
}

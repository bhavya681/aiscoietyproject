"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu } from "lucide-react";

import type { Profile, Role } from "@/app/lib/types";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import { Logo } from "@/app/components/ui/Logo";
import { MobileSidebar } from "./Sidebar";
import { ModeSwitcher } from "@/app/components/ui/ModeSwitcher";
import NotificationBell from "@/app/components/notifications/NotificationBell";

type NavbarProps = {
  user?: Profile | null;
  role?: Role;
  isPlatformAdmin?: boolean;
};

export default function Navbar({ user, role, isPlatformAdmin }: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border/70 bg-background/85 px-4 backdrop-blur-xl lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border/80 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Menu className="h-4 w-4" />
          </button>

          <Link href="/dashboard" className="flex min-w-0 items-center">
            <Logo size="md" className="shrink-0" />
          </Link>
        </div>

        <div className="flex items-center gap-2">
          <ModeSwitcher user={user} role={role} isPlatformAdmin={isPlatformAdmin} />
          <NotificationBell />
          <ThemeToggle />
        </div>
      </header>

      {/* Desktop chrome */}
      <header className="hidden lg:flex lg:h-14 items-center justify-between gap-3 border-b border-border/70 bg-background/85 px-6 backdrop-blur-xl">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link href="/dashboard" className="flex min-w-0 items-center">
            <Logo size="md" className="shrink-0" />
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <ModeSwitcher user={user} role={role} isPlatformAdmin={isPlatformAdmin} />
          <NotificationBell />
          <ThemeToggle />
        </div>
      </header>

      <MobileSidebar
        user={user}
        role={role}
        isPlatformAdmin={isPlatformAdmin}
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />
    </>
  );
}

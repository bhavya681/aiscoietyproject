"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Building2, Shield, User } from "lucide-react";
import { apiFetch } from "@/app/lib/api";
import type { Profile, ProfileResponse, Role } from "@/app/lib/types";
import { cn } from "@/app/lib/utils";

type Mode = "resident" | "society-admin" | "web-admin";

function resolveMode(pathname: string): Mode {
  if (pathname.startsWith("/main-admin")) return "web-admin";
  if (["/admin", "/payment-requests", "/watchman", "/security-watchmen", "/society-management", "/role-applications"].some((path) => pathname.startsWith(path))) return "society-admin";
  return "resident";
}

export function ModeSwitcher({
  user: userProp,
  isPlatformAdmin,
}: {
  user?: Profile | null;
  role?: Role;
  isPlatformAdmin?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [fetchedUser, setFetchedUser] = useState<Profile | null>(null);

  // Self-load profile when not provided (e.g. main-admin layout)
  useEffect(() => {
    if (userProp !== undefined) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch<ProfileResponse>("/users/profile");
        if (!cancelled) setFetchedUser(data.profile);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userProp]);

  const user = userProp !== undefined ? userProp : fetchedUser;
  const societyRole = user?.activeSociety?.role;
  const canSocietyAdmin = Boolean(societyRole && societyRole !== "resident");
  const canWebAdmin = Boolean(isPlatformAdmin ?? user?.platformAdmin);

  const options: { key: Mode; label: string; short: string; href: string; icon: typeof User }[] = [
    { key: "resident", label: "Resident", short: "User", href: "/dashboard", icon: User },
  ];
  if (canSocietyAdmin) {
    const roleLabel = societyRole === "owner" ? "Society owner" : societyRole === "admin" ? "Committee workspace" : `${societyRole!.replace("_", " ")} workspace`;
    const societyHref = societyRole === "watchman" ? "/watchman" : societyRole === "internal_auditor" || societyRole === "external_auditor" ? "/admin/reports" : societyRole === "accountant" || societyRole === "treasurer" ? "/payment-requests" : "/admin";
    options.push({ key: "society-admin", label: roleLabel, short: "Society", href: societyHref, icon: Building2 });
  }
  if (canWebAdmin) options.push({ key: "web-admin", label: "Web Admin", short: "Web", href: "/main-admin", icon: Shield });

  // No switcher until we know permissions; and hide if only 1 mode.
  if (!user || options.length < 2) return null;

  const active = resolveMode(pathname);

  return (
    <div className="no-scrollbar inline-flex max-w-[min(52vw,250px)] shrink-0 items-center gap-0.5 overflow-x-auto rounded-xl border border-border/80 bg-muted/40 p-1 shadow-sm">
      {options.map((opt) => {
        const Icon = opt.icon;
        const isActive = active === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            onClick={() => {
              if (!isActive) router.push(opt.href);
            }}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-all whitespace-nowrap",
              isActive
                ? "bg-card text-foreground shadow-sm ring-1 ring-border/60"
                : "text-muted-foreground hover:text-foreground"
            )}
            aria-pressed={isActive}
            aria-label={opt.label}
            title={opt.label}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline">{opt.label}</span>
            <span className="md:hidden">{opt.short}</span>
          </button>
        );
      })}
    </div>
  );
}

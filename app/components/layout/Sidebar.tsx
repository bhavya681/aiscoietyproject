"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  Bot,
  Building2,
  ChevronLeft,
  ChevronRight,
  History,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Shield,
  TrendingUp,
  User,
  UserPlus,
  Home,
  Wrench,
  ShieldCheck,
  DoorOpen,
  X,
  ClipboardList,
  Percent,
} from "lucide-react";

import { apiFetch } from "@/app/lib/api";
import type { Profile, Role, SocietySummary } from "@/app/lib/types";
import { canManageSocietySecurity, canUseSocietyWorkspace, type MembershipRole } from "@/app/lib/types";
import ThemeToggle from "@/app/components/ui/ThemeToggle";
import { cn } from "@/app/lib/utils";
import { Logo } from "@/app/components/ui/Logo";
import { clearProfileCache } from "@/app/lib/profileCache";
import { useSidebarScroll } from "./useSidebarScroll";

const WORKSPACE_NAVIGATION = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Maintenance", href: "/maintenance", icon: Wrench },
  { name: "Payment history", href: "/maintenance/history", icon: History },
  { name: "Gate & visitors", href: "/security-visitors", icon: DoorOpen },
] as const;

const SUPPORT_NAVIGATION = [
  { name: "AI assistant", href: "/ai", icon: Bot },
  { name: "Profile", href: "/profile", icon: User },
  { name: "My flats", href: "/my-flats", icon: Home },
] as const;

const ROLE_REQUEST_NAVIGATION = [
  { name: "Apply for Role", href: "/role-applications", icon: UserPlus },
] as const;

const ADMIN_NAVIGATION = [
  { name: "Committee workspace", href: "/admin", icon: Shield },
  { name: "Buildings, wings & flats", href: "/society-management?tab=structure", icon: Building2 },
  { name: "Assignment requests", href: "/society-management?tab=requests", icon: ClipboardList },
  { name: "Maintenance rates & bills", href: "/society-management?tab=rates", icon: Percent },
  { name: "Pricing Rules", href: "/admin/maintenance/pricing", icon: Percent },
  { name: "Payment settings", href: "/payment-settings", icon: ClipboardList },
  { name: "Payment approvals", href: "/payment-requests", icon: ClipboardList },
  { name: "Role requests", href: "/role-requests", icon: UserPlus },
  { name: "Reports & Charts", href: "/admin/reports", icon: TrendingUp },
  { name: "Security & Watchmen", href: "/security-watchmen", icon: ShieldCheck },
] as const;

function committeeNavigation(role?: MembershipRole | null) {
  if (!canUseSocietyWorkspace(role)) return [];
  // Watchmen have a dedicated duty workspace. Do not show the society
  // security-admin page, which they are not authorized to open.
  if (role === "watchman") return [];
  if (role === "internal_auditor" || role === "external_auditor") {
    return ADMIN_NAVIGATION.filter((item) => ["Committee workspace", "Reports & Charts"].includes(item.name));
  }
  if (role === "accountant") {
    return ADMIN_NAVIGATION.filter((item) => ["Payment settings", "Reports & Charts"].includes(item.name));
  }
  // Chairman, Secretary and Treasurer are the committee-admin modes. They
  // share the full society administration workspace; the visible label still
  // communicates which committee role is currently active.
  return ADMIN_NAVIGATION;
}

function committeeLabel(role?: MembershipRole | null) {
  if (role === "owner") return "Society owner";
  if (role === "admin") return "Committee workspace";
  if (role) return `${role.replace("_", " ")} workspace`;
  return "Society workspace";
}

const WATCHMAN_NAVIGATION = [
  { name: "Watchman dashboard", href: "/watchman", icon: ShieldCheck },
  { name: "Visitor & delivery approvals", href: "/security-visitors", icon: DoorOpen },
] as const;

const SECURITY_NAVIGATION = [
  { name: "Security & Watchmen", href: "/security-watchmen", icon: ShieldCheck },
] as const;

const MAIN_ADMIN_NAVIGATION = [
  { name: "Website Admin", href: "/main-admin", icon: Shield },
] as const;

const SOCIETY_NAVIGATION = [
  { name: "Your societies", href: "/societies", icon: Building2 },
  { name: "Society chat", href: "/societies/chat", icon: MessageCircle },
] as const;

function isActive(pathname: string, href: string, search: string) {
  const [baseHref, query] = href.split("?");
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const normalizedBase = baseHref.replace(/\/+$/, "") || "/";
  if (query) {
    if (normalizedPath !== normalizedBase) return false;
    const expected = new URLSearchParams(query);
    const actual = new URLSearchParams(search);
    return [...expected.entries()].every(([key, value]) => actual.get(key) === value);
  }

  if (baseHref === "/maintenance") {
    return (
      normalizedPath === "/maintenance" ||
      normalizedPath.startsWith("/maintenance/invoice")
    );
  }

  return normalizedPath === normalizedBase || normalizedPath.startsWith(`${normalizedBase}/`);
}

function activeHrefForItems(
  items: ReadonlyArray<{ href: string }>,
  pathname: string,
  search: string,
) {
  return items
    .filter((item) => isActive(pathname, item.href, search))
    .sort((left, right) => right.href.length - left.href.length)[0]?.href;
}

function sidebarStorageKey(user?: Profile | null, isPlatformAdmin?: boolean) {
  return `societyai:sidebar:${isPlatformAdmin ? "platform" : "society"}:${user?.activeSocietyId ?? "none"}:${user?.activeSociety?.role ?? "resident"}`;
}

type SidebarProps = {
  role?: Role;
  user?: Profile | null;
  isPlatformAdmin?: boolean;
  onCollapse?: (collapsed: boolean) => void;
};

export default function Sidebar({ role, user, isPlatformAdmin, onCollapse }: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const societyRole = user?.activeSociety?.role;
  const committeeItems = committeeNavigation(societyRole);
  const watchmanOnly = societyRole === "watchman";
  const navRef = useSidebarScroll({ storageKey: sidebarStorageKey(user, isPlatformAdmin) });
  const [collapsed, setCollapsed] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("societyai:sidebar-collapsed") === "true";
  });

  function toggle() {
    const next = !collapsed;
    setCollapsed(next);
    window.localStorage.setItem("societyai:sidebar-collapsed", String(next));
    onCollapse?.(next);
  }

  return (
    <aside
      suppressHydrationWarning
      className={cn(
        "sticky top-0 hidden h-full shrink-0 flex-col border-r border-border/70 bg-card/35 transition-[width] duration-200 lg:flex relative",
        collapsed ? "w-[72px]" : "w-[252px]"
      )}
    >
      <div className="flex h-14 items-center justify-between gap-2 border-b border-border/60 px-3">
        {!collapsed && (
          <Link href="/dashboard" className="flex items-center">
            <Logo size="sm" />
          </Link>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            collapsed && "mx-auto"
          )}
        >
          <ChevronLeft
            className={cn(
              "h-3.5 w-3.5 transition-transform duration-200",
              collapsed && "rotate-180"
            )}
          />
        </button>
      </div>

      <SocietySwitcher user={user} collapsed={collapsed} />

      <nav ref={navRef} className="flex-1 overflow-y-auto px-2.5 py-4" aria-label="Application navigation">
        {!watchmanOnly && (
          <NavGroup
            label="Workspace"
            items={WORKSPACE_NAVIGATION}
            pathname={pathname}
            search={searchParams.toString()}
            collapsed={collapsed}
          />
        )}

        {!watchmanOnly && (
          <div className="mt-5">
            <NavGroup
              label="Your account"
              items={SUPPORT_NAVIGATION}
              pathname={pathname}
              search={searchParams.toString()}
              collapsed={collapsed}
            />
          </div>
        )}

        <div className="mt-5">
          <NavGroup
            label="Requests"
            items={ROLE_REQUEST_NAVIGATION}
            pathname={pathname}
            search={searchParams.toString()}
            collapsed={collapsed}
          />
        </div>

        {!watchmanOnly && (
          <div className="mt-5">
            <NavGroup
              label="Society"
              items={SOCIETY_NAVIGATION}
              pathname={pathname}
              search={searchParams.toString()}
              collapsed={collapsed}
            />
          </div>
        )}

        {committeeItems.length > 0 && (
          <div className="mt-5">
            <NavGroup
              label={committeeLabel(societyRole)}
              items={committeeItems}
              pathname={pathname}
              search={searchParams.toString()}
              collapsed={collapsed}
            />
          </div>
        )}

        {!watchmanOnly && role !== "admin" && committeeItems.length === 0 && canManageSocietySecurity(societyRole) && (
          <div className="mt-5">
            <NavGroup
              label="Security"
              items={SECURITY_NAVIGATION}
              pathname={pathname}
              search={searchParams.toString()}
              collapsed={collapsed}
            />
          </div>
        )}

        {societyRole === "watchman" && (
          <div className="mt-5">
            <NavGroup
              label="Watchman"
              items={WATCHMAN_NAVIGATION}
              pathname={pathname}
              search={searchParams.toString()}
              collapsed={collapsed}
            />
          </div>
        )}

        {isPlatformAdmin && (
          <div className="mt-5">
            <NavGroup
              label="Website Admin"
              items={MAIN_ADMIN_NAVIGATION}
              pathname={pathname}
              search={searchParams.toString()}
              collapsed={collapsed}
            />
          </div>
        )}
      </nav>

      <SidebarAccount user={user} collapsed={collapsed} />
    </aside>
  );
}

function SocietySwitcher({
  user,
  collapsed,
}: {
  user?: Profile | null;
  collapsed: boolean;
}) {
  const [switching, setSwitching] = useState(false);
  const societies: SocietySummary[] = user?.societies ?? [];
  const activeSocietyId = user?.activeSocietyId ?? null;

  async function handleSwitch(societyId: string) {
    if (!societyId || societyId === activeSocietyId) {
      return;
    }

    setSwitching(true);

    try {
      await apiFetch("/societies/switch", {
        method: "POST",
        body: { societyId },
      });

      clearProfileCache();
      window.dispatchEvent(new CustomEvent("societyai:profile-changed"));
      setSwitching(false);
    } catch {
      setSwitching(false);
    }
  }

  if (collapsed) {
    return (
      <div className="border-b border-border/60 p-2.5">
        <Link
          href="/societies"
          title="Switch society"
          className="flex h-9 w-9 items-center justify-center rounded-[9px] border border-border/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Building2 className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  if (societies.length === 0) {
    return (
      <div className="border-b border-border/60 p-3">
        <Link
          href="/societies"
          className="flex items-center justify-between rounded-[10px] border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <span>Create or join a society</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    );
  }

  return (
    <div className="border-b border-border/60 px-3 py-3">
      <p className="mb-1.5 px-1 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground/70">
        Society
      </p>
      <div className="relative">
        <select
          value={activeSocietyId ?? ""}
          onChange={(event) => handleSwitch(event.target.value)}
          disabled={switching}
          aria-label="Active society"
          className="h-9 w-full appearance-none rounded-[9px] border border-border bg-card px-2.5 pr-7 text-[12px] font-medium text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60"
        >
          {activeSocietyId === null && (
            <option value="">Select a society</option>
          )}
          {societies.map((society) => (
            <option key={society._id} value={society._id}>
              {society.name}
            </option>
          ))}
        </select>
        <ChevronRight className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 rotate-90 text-muted-foreground" />
      </div>
      {switching && (
        <p className="mt-1 px-1 text-[10px] text-muted-foreground">
          Switching...
        </p>
      )}
    </div>
  );
}

function NavGroup({
  label,
  items,
  pathname,
  search,
  collapsed,
}: {
  label: string;
  items: ReadonlyArray<{
    name: string;
    href: string;
    icon: typeof LayoutDashboard;
  }>;
  pathname: string;
  search: string;
  collapsed: boolean;
}) {
  const activeHref = activeHrefForItems(items, pathname, search);

  return (
    <div>
      {!collapsed && (
        <p className="mb-1.5 px-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground/70">
          {label}
        </p>
      )}

      <div className="space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.href === activeHref;

          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.name : undefined}
              className={cn(
                "group flex h-9 items-center gap-2.5 rounded-[9px] px-2.5 text-[13px] font-medium transition-colors",
                collapsed && "justify-center px-0",
                active
                  ? "relative bg-accent font-semibold text-accent-foreground before:absolute before:bottom-2 before:left-0 before:top-2 before:w-0.5 before:rounded-full before:bg-primary"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              )}
              aria-current={active ? "page" : undefined}
              data-sidebar-active={active ? "true" : undefined}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              />
              {!collapsed && <span className="flex-1">{item.name}</span>}
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function SidebarAccount({
  user,
  collapsed,
  onNavigate,
  showTheme = true,
}: {
  user?: Profile | null;
  collapsed: boolean;
  onNavigate?: () => void;
  showTheme?: boolean;
}) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);

    try {
      await apiFetch("/users/logout", { method: "POST" });
    } catch {
      // Redirect regardless; the proxy will handle an expired session.
    } finally {
      setLoggingOut(false);
      clearProfileCache();
      onNavigate?.();
      router.replace("/login");
      router.refresh();
    }
  }

  if (collapsed) {
    return (
      <div className="border-t border-border/60 p-2.5">
        <div className="flex flex-col items-center gap-1.5">
          <Link
            href="/profile"
            title="Your profile"
            className="flex h-9 w-9 items-center justify-center rounded-[10px] overflow-hidden transition-opacity hover:opacity-90"
          >
            <img
              src={`https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(user?.name || "R")}`}
              alt={user?.name || "Resident"}
              className="h-9 w-9"
            />
          </Link>

          {showTheme && <ThemeToggle side="top" align="left" />}

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-9 w-9 items-center justify-center rounded-[10px] text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="border-t border-border/60 p-3">
      <Link
        href="/profile"
        onClick={onNavigate}
        className="group flex items-center gap-2.5 rounded-xl p-2 transition-colors hover:bg-muted/70"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] overflow-hidden">
          <img
            src={`https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(user?.name || "R")}`}
            alt={user?.name || "Resident"}
            className="h-9 w-9"
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-foreground">
            {user?.name ?? "Resident"}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">
            {user?.activeSociety?.role && user.activeSociety.role !== "resident"
              ? user.activeSociety.role === "owner"
                ? "Society owner"
                : `${user.activeSociety.role.replace("_", " ")} workspace`
              : user?.email || "Resident"}
          </span>
        </span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </Link>

      <div className="mt-2 flex items-center gap-1.5">
        {showTheme && <ThemeToggle side="top" align="left" />}

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] border border-border/70 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          {loggingOut ? "Signing out..." : "Sign out"}
        </button>
      </div>
    </div>
  );
}

export function MobileSidebar({
  user,
  role,
  isPlatformAdmin,
  open,
  onClose,
}: {
  user?: Profile | null;
  role?: Role;
  isPlatformAdmin?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const societyRole = user?.activeSociety?.role;
  const committeeItems = committeeNavigation(societyRole);
  const watchmanOnly = societyRole === "watchman";
  const navRef = useSidebarScroll({
    storageKey: sidebarStorageKey(user, isPlatformAdmin),
    open,
  });
  const groups = [
    ...(!watchmanOnly ? [{ label: "Workspace", items: WORKSPACE_NAVIGATION }] : []),
    ...(!watchmanOnly ? [{ label: "Your account", items: SUPPORT_NAVIGATION }] : []),
    { label: "Requests", items: ROLE_REQUEST_NAVIGATION },
    ...(!watchmanOnly ? [{ label: "Society", items: SOCIETY_NAVIGATION }] : []),
    ...(committeeItems.length > 0
      ? [{ label: committeeLabel(societyRole), items: committeeItems }]
      : []),
    ...(!watchmanOnly && role !== "admin" && committeeItems.length === 0 && canManageSocietySecurity(societyRole)
      ? [{ label: "Security", items: SECURITY_NAVIGATION }]
      : []),
    ...(societyRole === "watchman"
      ? [{ label: "Watchman", items: WATCHMAN_NAVIGATION }]
      : []),
    ...(isPlatformAdmin
      ? [{ label: "Website Admin", items: MAIN_ADMIN_NAVIGATION }]
      : []),
  ];

  return (
    <>
      <div
        className={cn(
          "fixed inset-0 z-40 bg-foreground/25 backdrop-blur-[2px] transition-opacity duration-200 lg:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0"
        )}
        onClick={onClose}
        aria-hidden
      />

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[286px] flex-col border-r border-border bg-card shadow-2xl transition-transform duration-200 ease-out lg:hidden",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-16 items-center justify-between border-b border-border/70 px-4">
          <Link href="/dashboard" onClick={onClose} className="flex items-center">
            <Logo size="md" />
          </Link>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav ref={navRef} className="flex-1 overflow-y-auto p-3" aria-label="Application navigation">
          {groups.map((group, index) => {
            const activeHref = activeHrefForItems(group.items, pathname, searchParams.toString());
            return (
            <div key={group.label} className={index > 0 ? "mt-5" : ""}>
              <p className="mb-1.5 px-2.5 text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground/70">
                {group.label}
              </p>

              <div className="space-y-0.5">
                {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = item.href === activeHref;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onClose}
                        className={cn(
                          "flex h-10 items-center gap-3 rounded-[10px] px-2.5 text-[13px] font-medium transition-colors",
                          active
                            ? "relative bg-accent font-semibold text-accent-foreground before:absolute before:bottom-2 before:left-0 before:top-2 before:w-0.5 before:rounded-full before:bg-primary"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground"
                        )}
                        aria-current={active ? "page" : undefined}
                        data-sidebar-active={active ? "true" : undefined}
                      >
                        <Icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground")} />
                        <span className="flex-1">{item.name}</span>
                      </Link>
                    );
                  })}
              </div>
            </div>
            );
          })}
        </nav>

        <SidebarAccount
          user={user}
          collapsed={false}
          onNavigate={onClose}
          showTheme={false}
        />
      </aside>
    </>
  );
}

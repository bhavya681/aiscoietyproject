"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Building2,
  CreditCard,
  BarChart3,
  Users,
  History,
  AlertTriangle,
  Activity,
  Shield,
  LayoutDashboard,
  ChevronLeft,
  ChevronRight,
  Building,
  DollarSign,
  FileText,
  RefreshCw,
  Menu,
  X,
} from "lucide-react";

import { cn } from "@/app/lib/utils";
import { ModeSwitcher } from "@/app/components/ui/ModeSwitcher";
import { useSidebarScroll } from "@/app/components/layout/useSidebarScroll";

const NAV_ITEMS = [
  { href: "/main-admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/main-admin/societies", label: "Societies", icon: Building2 },
  { href: "/main-admin/payments", label: "Payments", icon: CreditCard },
  { href: "/main-admin/payment-requests", label: "Payment approvals", icon: CreditCard },
  { href: "/main-admin/payment-config", label: "UPI approvals", icon: CreditCard },
  { href: "/main-admin/bills", label: "Bills", icon: FileText },
  { href: "/main-admin/interest", label: "Interest", icon: DollarSign },
  { href: "/main-admin/waivers", label: "Waivers", icon: FileText },
  { href: "/main-admin/reversals", label: "Reversals", icon: RefreshCw },
  { href: "/main-admin/audit", label: "Audit Logs", icon: History },
  { href: "/main-admin/activity", label: "Activity", icon: Activity },
  { href: "/main-admin/alerts", label: "Alerts", icon: AlertTriangle },
  { href: "/main-admin/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/main-admin/users", label: "Users", icon: Users },
  { href: "/main-admin/health", label: "Health", icon: Shield },
] as const;

function isActivePath(pathname: string, href: string) {
  const normalizedPath = pathname.replace(/\/+$/, "") || "/";
  const normalizedHref = href.replace(/\/+$/, "") || "/";
  if (normalizedHref === "/main-admin") return normalizedPath === normalizedHref;
  return normalizedPath === normalizedHref || normalizedPath.startsWith(normalizedHref + "/");
}

export default function MainAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setMobileOpen(false), 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  const activeLabel =
    NAV_ITEMS.find((i) => isActivePath(pathname, i.href))?.label || "Website Admin";
  const sidebarScrollRef = useSidebarScroll({ storageKey: "societyai:sidebar:platform" });

  return (
    <div className="min-h-screen bg-background">
      {mobileOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-foreground/30 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-label="Close menu"
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-screen w-[260px] flex-col border-r border-border bg-card transition-transform duration-200 lg:translate-x-0",
          mobileOpen ? "translate-x-0" : "-translate-x-full",
          collapsed ? "lg:w-[76px]" : "lg:w-[260px]"
        )}
      >
        <div className="flex h-16 items-center justify-between gap-2 border-b border-border px-4">
          <Link href="/main-admin" className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Building className="h-5 w-5" />
            </div>
            <div className={cn("min-w-0", collapsed && "lg:hidden")}>
              <p className="truncate text-sm font-semibold text-foreground">Website Admin</p>
              <p className="truncate text-[11px] text-muted-foreground">Platform control</p>
            </div>
          </Link>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              className="hidden h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:flex"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground lg:hidden"
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav ref={sidebarScrollRef} className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main admin navigation">
          <div className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = isActivePath(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    active
                      ? "relative bg-primary/10 font-semibold text-primary before:absolute before:bottom-2 before:left-0 before:top-2 before:w-0.5 before:rounded-full before:bg-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    collapsed && "lg:justify-center lg:px-2"
                  )}
                  aria-current={active ? "page" : undefined}
                  data-sidebar-active={active ? "true" : undefined}
                >
                  <item.icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-muted-foreground group-hover:text-foreground")} />
                  <span className={cn("truncate", collapsed && "lg:hidden")}>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>


      </aside>

      <div className={cn("min-h-screen transition-[padding] duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-[260px]")}>
        <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-foreground transition-colors hover:bg-muted lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <p className="truncate text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Main Admin</p>
                <h1 className="truncate text-base font-semibold text-foreground sm:text-lg">{activeLabel}</h1>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <div className="max-w-[58vw] sm:max-w-none overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <ModeSwitcher />
              </div>
            </div>
          </div>
        </header>

        <main className="p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-[1600px]">{children}</div>
        </main>
      </div>
    </div>
  );
}

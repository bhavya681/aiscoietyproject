"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Building2,
  CreditCard,
  BarChart3,
  Users,
  History,
  AlertTriangle,
  Activity,
  Shield,
  Settings,
  LayoutDashboard,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Building,
  DollarSign,
  Receipt,
  FileText,
  Search,
  RefreshCw,
  User,
  Briefcase,
} from "lucide-react";

import { apiFetch } from "@/app/lib/api";
import { cn } from "@/app/lib/utils";

const NAV_ITEMS = [
  { href: "/main-admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/main-admin/societies", label: "Societies", icon: Building2 },
  { href: "/main-admin/payments", label: "Payments", icon: CreditCard },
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

export default function MainAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [viewMode, setViewMode] = useState<"admin" | "normal">("admin");

  const toggleViewMode = () => {
    setViewMode((prev) => (prev === "admin" ? "normal" : "admin"));
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-foreground/30 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed lg:static z-50 h-screen w-64 border-r border-border bg-card flex flex-col transition-all duration-200",
          collapsed && "w-16"
        )}
      >
        {/* Header */}
        <div className="flex h-16 items-center justify-between gap-2 border-b border-border px-4">
          <Link href="/main-admin" className="flex items-center gap-2">
            <Building className="h-7 w-7 text-primary" />
            <span className={cn("font-semibold text-lg transition-opacity", collapsed && "opacity-0 w-0 overflow-hidden")}>
              Website Admin
            </span>
          </Link>
          <button
            onClick={() => setCollapsed(!collapsed)}
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background transition-colors hover:bg-muted",
              collapsed && "lg:mx-auto"
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-1" role="navigation" aria-label="Main admin navigation">
          {NAV_ITEMS.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary/10 text-primary border-l-2 border-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  collapsed && "justify-center px-2"
                )}
                title={collapsed ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
              >
                <item.icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className={cn("truncate transition-opacity", collapsed && "opacity-0 w-0 overflow-hidden")}>
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="border-t border-border p-4 space-y-2">
          <Link
            href="/dashboard"
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors",
              collapsed && "justify-center px-2"
            )}
            title={collapsed ? "Normal View" : undefined}
            onClick={() => setMobileOpen(false)}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            <span className={cn("truncate transition-opacity", collapsed && "opacity-0 w-0 overflow-hidden")}>
              Normal View
            </span>
          </Link>
          
          <div className="pt-2 border-t border-border/50">
            <button
              onClick={toggleViewMode}
              className={cn(
                "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
                collapsed && "justify-center px-2",
                viewMode === "admin"
                  ? "bg-primary/10 text-primary border-l-2 border-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
              title={collapsed ? (viewMode === "admin" ? "Switch to Normal" : "Switch to Admin") : undefined}
            >
              {viewMode === "admin" ? (
                <>
                  <User className="h-4 w-4 shrink-0" />
                  <span className={cn("truncate transition-opacity", collapsed && "opacity-0 w-0 overflow-hidden")}>
                    Admin Mode
                  </span>
                </>
              ) : (
                <>
                  <Briefcase className="h-4 w-4 shrink-0" />
                  <span className={cn("truncate transition-opacity", collapsed && "opacity-0 w-0 overflow-hidden")}>
                    Normal Mode
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile menu toggle */}
      <button
        className="lg:hidden fixed bottom-4 right-4 z-50 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg"
        onClick={() => setMobileOpen(true)}
        aria-label="Open menu"
      >
        <Building2 className="h-5 w-5" />
      </button>

      {/* Main content */}
      <main
        className={cn(
          "flex-1 min-w-0 lg:ml-64 transition-all duration-200",
          collapsed && "lg:ml-16"
        )}
      >
        <div className="min-h-screen bg-background">
          <header className="sticky top-0 z-30 border-b border-border bg-background/80 backdrop-blur-xl">
            <div className="flex h-16 items-center justify-between gap-4 px-6">
              <h1 className="text-xl font-semibold text-foreground">
                {NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(i.href + "/"))?.label ||
                  "Website Admin"}
              </h1>
              <div className="flex items-center gap-3">
                <button
                  onClick={toggleViewMode}
                  className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  {viewMode === "admin" ? (
                    <>
                      <User className="h-3.5 w-3.5" />
                      Admin Mode
                    </>
                  ) : (
                    <>
                      <Briefcase className="h-3.5 w-3.5" />
                      Normal Mode
                    </>
                  )}
                </button>
                <Link
                  href="/dashboard"
                  className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  Normal View
                </Link>
              </div>
            </div>
          </header>

          <div className="p-6">{children}</div>
        </div>
      </main>
    </div>
  );
}
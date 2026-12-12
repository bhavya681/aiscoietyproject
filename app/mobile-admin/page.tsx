"use client";

import { useCallback, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Users,
  CreditCard,
  DollarSign,
  AlertTriangle,
  History,
  Menu,
  X,
  ChevronLeft,
  Building2,
  Shield,
  Plus,
  Edit,
  Delete,
  Send,
  Lock,
  Unlock,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { cn } from "@/app/lib/utils";
import { formatNumber } from "@/app/lib/utils";
import { apiFetch } from "@/app/lib/api";
import {
  useAuth,
  useSocieties,
  useCurrentSociety,
  useBills,
  useMaintenance,
  useAdminUsers,
  useAdminCharts,
  useFinancialSummary,
  usePlatformDashboard,
  usePlatformSocieties,
  usePlatformUsers,
} from "@/app/lib/mobileHooks";

const TABS = [
  { href: "/mobile-admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/mobile-admin/bills", label: "Bills", icon: FileText },
  { href: "/mobile-admin/maintenance", label: "Maintenance", icon: Wallet },
  { href: "/mobile-admin/users", label: "Members", icon: Users },
  { href: "/mobile-admin/admin", label: "Admin", icon: Shield },
] as const;

type MobileTabHref = (typeof TABS)[number]["href"];

export default function MobileAdminPage() {
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeTabHref, setActiveTabHref] = useState<MobileTabHref>("/mobile-admin");

  const { user, token, signIn, signOut, loading: authLoading } = useAuth();
  const { data: societies, loading: societiesLoading } = useSocieties();
  const { data: currentSociety, refetch: refetchSociety } = useCurrentSociety();
  const { data: bills, refetch: refetchBills } = useBills({ all: true });
  const { data: maintenance, refetch: refetchMaintenance } = useMaintenance({
    all: true,
  });
  const { data: adminUsers, refetch: refetchAdminUsers } = useAdminUsers();
  const { data: charts } = useAdminCharts();
  const { data: financialSummary } = useFinancialSummary();
  const { data: platformDashboard } = usePlatformDashboard();
  const { data: platformSocieties } = usePlatformSocieties();
  const { data: platformUsers } = usePlatformUsers();

  const activeTab = TABS.find((t) => t.href === activeTabHref);
  const isPlatformAdmin = user?.role === "admin" || user?.platformAdmin === true;
  const canManage = currentSociety?.canManage ?? false;

  function selectTab(href: MobileTabHref) {
    if (href !== activeTabHref) {
      setActiveTabHref(href);
    }
    setMobileMenuOpen(false);
  }

  useEffect(() => {
    if (token && !user) {
      // profile fetch handled by useAuth
    }
  }, [token, user]);

  const handleLogout = async () => {
    await signOut();
    router.push("/login");
  };

  return (
    <div className="mobile-admin-compact min-h-screen bg-gray-50 text-foreground">
      {/* Mobile top bar */}
      <header className="fixed top-0 left-0 right-0 z-40 bg-background/80 backdrop-blur border-b border-border/60">
        <div className="flex items-center justify-between gap-3 px-3 py-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border/60 bg-card text-foreground transition-colors hover:bg-muted"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex items-center gap-2">
            <p className="truncate text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
              Society Admin
            </p>
            <h1 className="truncate text-sm font-semibold text-foreground">
              {currentSociety?.society?.name ?? "Loading…"}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "flex items-center gap-1.5 rounded-full border border-border/60 bg-background px-2 py-1 text-[10px] font-medium",
                canManage
                  ? "text-primary border-primary/30 bg-primary/5"
                  : "text-muted-foreground"
              )}
            >
              {canManage ? (
                <>
                  <span className="flex h-1.5 w-1.5 rounded-full bg-primary" />
                  {isPlatformAdmin ? "Platform Admin" : "Society Admin"}
                </>
              ) : (
                <>
                  <span className="flex h-1.5 w-1.5 rounded-full bg-muted" />
                  Resident
                </>
              )}
            </span>
            {user?.name ? (
              <button
                type="button"
                onClick={handleLogout}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-border/60 bg-card text-foreground transition-colors hover:bg-muted"
                aria-label="Log out"
              >
                <Send className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Mobile sidebar overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-45 bg-foreground/40 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-screen flex-col border-r border-border bg-card w-[280px] transition-transform duration-200 lg:relative lg:static lg:inset-0 lg:h-auto lg:flex-row lg:border-r-0 lg:bg-transparent lg:w-auto",
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-14 items-center justify-between border-b border-border px-4">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">
                Society Admin
              </p>
              <p className="text-[10px] text-muted-foreground">
                Platform control center
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-muted lg:hidden"
            aria-label="Close menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {TABS.map((tab) => {
            const active = activeTabHref === tab.href;
            return (
              <button
                key={tab.href}
                type="button"
                onClick={() => selectTab(tab.href)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors text-left",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <tab.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-border">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-destructive hover:bg-destructive/10"
          >
            <Send className="h-4 w-4" /> Sign out
          </button>
        </div>
      </aside>

      <div className={cn("pt-16 pb-24", !mobileMenuOpen ? "lg:pl-0" : "")}>
        {/* Bottom tab bar (mobile) */}
        <nav
          className={cn(
            "fixed bottom-0 left-0 right-0 z-40 border-t border-border/60 bg-background/80 backdrop-blur",
            "lg:hidden"
          )}
        >
          <div className="flex h-16 items-center justify-around px-2">
            {TABS.map((tab) => {
              const active = activeTabHref === tab.href;
              return (
                <button
                  key={tab.href}
                  type="button"
                  onClick={() => selectTab(tab.href)}
                  className={cn(
                    "flex flex-col items-center gap-1 px-2 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "text-primary"
                      : "text-muted-foreground"
                  )}
                >
                  <tab.icon className={cn("h-4 w-4", active ? "text-primary" : "text-muted-foreground")} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Page content */}
        <main className="px-4 py-3 lg:px-6 lg:py-6">
          {authLoading ? (
            <div className="flex h-[300px] items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            </div>
          ) : activeTab?.label === "Dashboard" ? (
            <MobileDashboard
              currentSociety={currentSociety}
              bills={bills}
              maintenance={maintenance}
              charts={charts}
              financialSummary={financialSummary}
              platformDashboard={platformDashboard}
              platformSocieties={platformSocieties}
              platformUsers={platformUsers}
              refetchBills={refetchBills}
              refetchMaintenance={refetchMaintenance}
              refetchAdminUsers={refetchAdminUsers}
              refetchSociety={refetchSociety}
              onNavigate={selectTab}
              canManage={canManage}
              isPlatformAdmin={isPlatformAdmin}
            />
          ) : activeTab?.label === "Bills" ? (
            <MobileBills bills={bills} refetch={refetchBills} canManage={canManage} isPlatformAdmin={isPlatformAdmin} />
          ) : activeTab?.label === "Maintenance" ? (
            <MobileMaintenance maintenance={maintenance} refetch={refetchMaintenance} canManage={canManage} isPlatformAdmin={isPlatformAdmin} />
          ) : activeTab?.label === "Members" ? (
            <MobileMembers adminUsers={adminUsers} refetch={refetchAdminUsers} canManage={canManage} />
          ) : (
            <MobileAdminSection
              currentSociety={currentSociety}
              adminUsers={adminUsers}
              refetch={refetchAdminUsers}
              canManage={canManage}
              isPlatformAdmin={isPlatformAdmin}
              platformSocieties={platformSocieties}
              platformUsers={platformUsers}
            />
          )}
        </main>
      </div>
    </div>
  );
}

/* ========================================================================
 * Dashboard
 * ======================================================================== */

function MobileDashboard({
  currentSociety,
  bills,
  maintenance,
  charts,
  financialSummary,
  platformDashboard,
  platformSocieties,
  platformUsers,
  refetchBills,
  refetchMaintenance,
  refetchAdminUsers,
  refetchSociety,
  onNavigate,
  canManage,
  isPlatformAdmin,
}: {
  currentSociety: any;
  bills: any;
  maintenance: any;
  charts: any;
  financialSummary: any;
  platformDashboard: any;
  platformSocieties: any;
  platformUsers: any;
  refetchBills: () => void;
  refetchMaintenance: () => void;
  refetchAdminUsers: () => void;
  refetchSociety: () => void;
  onNavigate: (href: MobileTabHref) => void;
  canManage: boolean;
  isPlatformAdmin: boolean;
}) {
  const billList = bills?.bills ?? [];
  const maintenanceList = maintenance?.maintenance ?? [];
  const totalPending = maintenanceList.reduce(
    (sum: number, m: any) => sum + (m.status !== "paid" ? m.pendingAmount : 0),
    0
  );

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
            Overview
          </p>
          <h2 className="text-lg font-semibold text-foreground">
            {currentSociety?.society?.name ?? "Society"}
          </h2>
        </div>
        <button
          onClick={() => {
            refetchBills();
            refetchMaintenance();
            refetchAdminUsers();
            refetchSociety();
          }}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-card text-foreground transition-colors hover:bg-muted"
          aria-label="Refresh"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      <section className="grid grid-cols-2 gap-3">
        <StatCardMobile
          label="Total Bills"
          value={formatNumber(billList.length)}
          icon={<FileText className="h-4 w-4 text-amber-500" />}
          trend={billList.length > 0 ? `${billList.length} bills` : "No bills"}
        />
        <StatCardMobile
          label="Pending Amount"
          value={`₹${(totalPending / 100).toFixed(2)}`}
          icon={<Wallet className="h-4 w-4 text-primary" />}
          trend={totalPending > 0 ? "Due from members" : "All clear"}
        />
        <StatCardMobile
          label="Members"
          value={formatNumber(currentSociety?.society?.memberCount ?? 0)}
          icon={<Users className="h-4 w-4 text-blue-500" />}
          trend={canManage ? "Manage members" : "View only"}
        />
        <StatCardMobile
          label="Role"
          value={isPlatformAdmin ? "Platform Admin" : canManage ? "Society Admin" : "Resident"}
          icon={<Shield className="h-4 w-4" />}
          trend={isPlatformAdmin ? "All societies" : canManage ? "This society" : "Read only"}
        />
      </section>

      <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
          <h3 className="text-sm font-semibold text-foreground">Recent Bills</h3>
          <button
            type="button"
            onClick={() => onNavigate("/mobile-admin/bills")}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
          >
            View all
          </button>
        </div>
        <div className="divide-y divide-border/60">
          {(billList?.slice(0, 5) ?? []).map((bill: any) => (
            <div key={bill._id} className="px-4 py-3 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {bill.billNumber ?? "Bill"}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">
                  {bill.billingPeriod} • {bill.status}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm font-semibold text-foreground">
                  ₹{(bill.outstandingPaise ?? 0) / 100}
                </p>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                    bill.status === "paid"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : bill.status === "overdue"
                        ? "border-rose-200 bg-rose-50 text-rose-700"
                        : "border-amber-200 bg-amber-50 text-amber-700"
                  )}
                >
                  {bill.status}
                </span>
              </div>
            </div>
          ))}
          {billList?.length === 0 && (
            <div className="px-4 py-4 text-center">
              <p className="text-sm text-muted-foreground">No bills found.</p>
            </div>
          )}
        </div>
      </section>

      {canManage && (
        <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">Pending Maintenance</h3>
            <button
              type="button"
              onClick={() => onNavigate("/mobile-admin/maintenance")}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
            >
              View all
            </button>
          </div>
          <div className="divide-y divide-border/60">
            {(maintenanceList?.slice(0, 5) ?? []).map((m: any) => (
              <div key={m._id} className="px-4 py-3 flex items-center justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">
                    {m.userId?.name ?? "Member"}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {new Date(m.dueDate).toLocaleDateString()} • Flat {m.userId?.flat ?? ""}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-foreground">
                    ₹{(m.pendingAmount ?? 0) / 100}
                  </p>
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                      m.status === "paid"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : m.status === "overdue"
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-amber-200 bg-amber-50 text-amber-700"
                    )}
                  >
                    {m.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {isPlatformAdmin && platformDashboard && (
        <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
          <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-3">
            <h3 className="text-sm font-semibold text-foreground">Platform Overview</h3>
          </div>
          <div className="grid grid-cols-2 gap-3 p-4">
            <div className="px-3 py-2 rounded-lg border border-border/60 bg-muted/50">
              <p className="text-[10px] text-muted-foreground uppercase">Total Societies</p>
              <p className="text-sm font-semibold text-foreground">
                {formatNumber(platformDashboard.overview.totalSocieties)}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg border border-border/60 bg-muted/50">
              <p className="text-[10px] text-muted-foreground uppercase">Total Users</p>
              <p className="text-sm font-semibold text-foreground">
                {formatNumber(platformDashboard.overview.totalUsers)}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg border border-border/60 bg-muted/50">
              <p className="text-[10px] text-muted-foreground uppercase">Total Bills</p>
              <p className="text-sm font-semibold text-foreground">
                {formatNumber(platformDashboard.overview.totalBills)}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg border border-border/60 bg-muted/50">
              <p className="text-[10px] text-muted-foreground uppercase">Outstanding</p>
              <p className="text-sm font-semibold text-foreground">
                {platformDashboard.overview.totalOutstanding}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function StatCardMobile({
  label,
  value,
  icon,
  trend,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  trend: string;
}) {
  return (
    <div className="rounded-xl border border-border/80 bg-card p-3 shadow-card">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] font-medium text-muted-foreground">{label}</p>
          <p className="text-lg font-bold text-foreground">{value}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{trend}</p>
        </div>
        <div className="h-8 w-8 flex items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </div>
      </div>
    </div>
  );
}

/* ========================================================================
 * Bills
 * ======================================================================== */

function MobileBills({
  bills,
  refetch,
  canManage,
  isPlatformAdmin,
}: {
  bills: any;
  refetch: () => void;
  canManage: boolean;
  isPlatformAdmin: boolean;
}) {
  const billList = bills?.bills ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
            Bills
          </p>
          <h2 className="text-lg font-semibold text-foreground">
            All Bills
          </h2>
        </div>
        <button
          onClick={refetch}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-card text-foreground transition-colors hover:bg-muted"
          aria-label="Refresh"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {canManage && (
        <button
          onClick={() => {}}
          className="inline-flex w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          <Plus className="h-4 w-4" /> Generate Bill
        </button>
      )}

      <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border/70 bg-muted/50">
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Bill #</th>
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Period</th>
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground text-right">Outstanding</th>
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {billList.map((bill: any) => (
              <tr key={bill._id} className="hover:bg-muted/30">
                <td className="px-4 py-3 text-sm font-medium text-foreground">
                  {bill.billNumber}
                </td>
                <td className="px-4 py-3 text-sm text-muted-foreground">
                  {bill.billingPeriod}
                </td>
                <td className="px-4 py-3 text-sm font-medium text-right text-foreground">
                  ₹{(bill.outstandingPaise ?? 0) / 100}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                      bill.status === "paid"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : bill.status === "overdue"
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-amber-200 bg-amber-50 text-amber-700"
                    )}
                  >
                    {bill.status}
                  </span>
                </td>
              </tr>
            ))}
            {billList.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center">
                  <p className="text-sm text-muted-foreground">No bills found.</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isPlatformAdmin && (
        <div className="rounded-lg border border-border bg-muted/50 p-3">
          <p className="text-[11px] font-medium text-primary">
            Platform Admin: You can modify bills in any society.
          </p>
          {billList.length > 0 && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Bills older than 12 months require platform admin to edit.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ========================================================================
 * Maintenance
 * ======================================================================== */

function MobileMaintenance({
  maintenance,
  refetch,
  canManage,
  isPlatformAdmin,
}: {
  maintenance: any;
  refetch: () => void;
  canManage: boolean;
  isPlatformAdmin: boolean;
}) {
  const list = maintenance?.maintenance ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
            Maintenance
          </p>
          <h2 className="text-lg font-semibold text-foreground">Records</h2>
        </div>
        <button
          onClick={refetch}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-card text-foreground transition-colors hover:bg-muted"
          aria-label="Refresh"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {canManage && (
        <button
          onClick={() => {}}
          className="inline-flex w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          <Plus className="h-4 w-4" /> Create Record
        </button>
      )}

      <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border/70 bg-muted/50">
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Member</th>
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Due Date</th>
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground text-right">Pending</th>
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {list.map((m: any) => (
              <tr key={m._id} className="hover:bg-muted/30">
                <td className="px-4 py-3 text-sm font-medium text-foreground truncate">
                  {m.userId?.name ?? "Member"}
                </td>
                <td className="px-4 py-3 text-sm text-muted-foreground">
                  {new Date(m.dueDate).toLocaleDateString()}
                </td>
                <td className="px-4 py-3 text-sm font-medium text-right text-foreground">
                  ₹{(m.pendingAmount ?? 0) / 100}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                      m.status === "paid"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : m.status === "overdue"
                          ? "border-rose-200 bg-rose-50 text-rose-700"
                          : "border-amber-200 bg-amber-50 text-amber-700"
                    )}
                  >
                    {m.status}
                  </span>
                </td>
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center">
                  <p className="text-sm text-muted-foreground">No maintenance records.</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {isPlatformAdmin && (
        <div className="rounded-lg border border-border bg-muted/50 p-3">
          <p className="text-[11px] font-medium text-primary">
            Platform Admin: You can modify maintenance in any society.
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Records older than 12 months require platform admin to edit.
          </p>
        </div>
      )}
    </div>
  );
}

/* ========================================================================
 * Members
 * ======================================================================== */

function MobileMembers({
  adminUsers,
  refetch,
  canManage,
}: {
  adminUsers: any;
  refetch: () => void;
  canManage: boolean;
}) {
  const members = adminUsers?.members ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
            Members
          </p>
          <h2 className="text-lg font-semibold text-foreground">Society Members</h2>
        </div>
        <button
          onClick={refetch}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-card text-foreground transition-colors hover:bg-muted"
          aria-label="Refresh"
        >
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      {canManage && (
        <button
          onClick={() => {}}
          className="inline-flex w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          <Plus className="h-4 w-4" /> Add Member
        </button>
      )}

      <div className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border/70 bg-muted/50">
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Name</th>
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Flat</th>
              <th className="px-4 py-3 text-[11px] font-semibold text-muted-foreground">Role</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {members.map((m: any) => (
              <tr key={m._id} className="hover:bg-muted/30">
                <td className="px-4 py-3 text-sm font-medium text-foreground truncate">
                  {m.name}
                </td>
                <td className="px-4 py-3 text-sm text-muted-foreground truncate">
                  {m.flat ?? ""}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                      m.role === "owner"
                        ? "border-purple-200 bg-purple-50 text-purple-700"
                        : m.role === "admin"
                          ? "border-blue-200 bg-blue-50 text-blue-700"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                    )}
                  >
                    {m.role}
                  </span>
                </td>
              </tr>
            ))}
            {members.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center">
                  <p className="text-sm text-muted-foreground">No members found.</p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ========================================================================
 * Admin Section
 * ======================================================================== */

type AssignmentRequest = {
  _id: string;
  status: "pending" | "approved" | "rejected";
  relationship: string;
  createdAt?: string;
  userId: { name?: string; email?: string; phone?: string } | string;
  flatId:
    | {
        number?: string;
        buildingId?: { name?: string } | string;
        wingId?: { name?: string } | string;
      }
    | string;
};

function MobileAssignmentRequests() {
  const [requests, setRequests] = useState<AssignmentRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionId, setActionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await apiFetch<{ associations: AssignmentRequest[] }>("/flat-associations");
      setRequests(result.associations ?? []);
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load assignment requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function review(requestId: string, action: "approve" | "reject") {
    if (action === "reject" && !window.confirm("Reject this flat assignment request?")) {
      return;
    }

    setActionId(requestId);
    setError("");

    try {
      await apiFetch(`/flat-associations/${requestId}`, {
        method: "PATCH",
        body: { action },
      });
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update this request.");
    } finally {
      setActionId(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
      <div className="flex items-start justify-between gap-3 border-b border-border/70 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Flat assignment requests</h3>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Residents can submit their building, wing, and flat details directly. Review them here.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-card text-foreground transition-colors hover:bg-muted"
          aria-label="Refresh assignment requests"
        >
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </button>
      </div>

      {error && <p className="border-b border-destructive/20 bg-destructive/[0.06] px-4 py-2.5 text-[11px] text-destructive">{error}</p>}

      <div className="space-y-2 p-3">
        {loading ? (
          [1, 2].map((item) => <div key={item} className="skeleton-shimmer h-24 rounded-lg bg-muted" />)
        ) : requests.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/80 px-3 py-6 text-center">
            <p className="text-sm font-medium text-foreground">No assignment requests</p>
            <p className="mt-1 text-[11px] text-muted-foreground">New resident requests will appear here.</p>
          </div>
        ) : (
          requests.map((request) => {
            const resident = typeof request.userId === "object" ? request.userId : null;
            const flat = typeof request.flatId === "object" ? request.flatId : null;
            const building = flat?.buildingId && typeof flat.buildingId === "object" ? flat.buildingId.name : "";
            const wing = flat?.wingId && typeof flat.wingId === "object" ? flat.wingId.name : "";
            const isPending = request.status === "pending";

            return (
              <article key={request._id} className="rounded-lg border border-border/70 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{resident?.name ?? "Resident"}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{resident?.email ?? resident?.phone ?? "Resident request"}</p>
                  </div>
                  <span className={cn(
                    "rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize",
                    request.status === "approved" && "border-emerald-200 bg-emerald-50 text-emerald-700",
                    request.status === "rejected" && "border-rose-200 bg-rose-50 text-rose-700",
                    request.status === "pending" && "border-amber-200 bg-amber-50 text-amber-700",
                  )}>{request.status}</span>
                </div>
                <p className="mt-2 text-xs font-medium text-foreground">
                  {[building, wing, flat?.number].filter(Boolean).join(" · ") || "Flat details pending"}
                </p>
                <p className="mt-1 text-[11px] capitalize text-muted-foreground">
                  {request.relationship.replaceAll("_", " ")}
                  {request.createdAt ? ` · ${new Date(request.createdAt).toLocaleDateString()}` : ""}
                </p>
                {isPending && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={actionId !== null}
                      onClick={() => void review(request._id, "approve")}
                      className="h-9 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {actionId === request._id ? "Updating..." : "Approve"}
                    </button>
                    <button
                      type="button"
                      disabled={actionId !== null}
                      onClick={() => void review(request._id, "reject")}
                      className="h-9 rounded-lg border border-border px-3 text-xs font-medium text-foreground transition hover:bg-muted disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}

function MobileAdminSection({
  currentSociety,
  adminUsers,
  refetch,
  canManage,
  isPlatformAdmin,
  platformSocieties,
  platformUsers,
}: {
  currentSociety: any;
  adminUsers: any;
  refetch: () => void;
  canManage: boolean;
  isPlatformAdmin: boolean;
  platformSocieties: any;
  platformUsers: any;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">
            Administration
          </p>
          <h2 className="text-lg font-semibold text-foreground">
            {isPlatformAdmin ? "Platform Admin" : "Society Admin"}
          </h2>
        </div>
      </div>

      {isPlatformAdmin ? (
        <>
          <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
            <div className="p-4">
              <h3 className="text-sm font-semibold text-foreground mb-3">
                All Societies
              </h3>
              <div className="space-y-2">
                {(platformSocieties?.societies ?? []).slice(0, 5).map((s: any) => (
                  <div key={s._id} className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-border/60 hover:bg-muted/30">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {s.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {s.memberCount} members • {s.billCount} bills
                      </p>
                    </div>
                    <span className="text-right">
                      <span className="text-sm font-semibold text-foreground">
                        {s.outstanding}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
            <div className="p-4">
              <h3 className="text-sm font-semibold text-foreground mb-3">
                Platform Users
              </h3>
              <div className="space-y-2">
                {(platformUsers?.users ?? []).slice(0, 5).map((u: any) => (
                  <div key={u._id} className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-border/60 hover:bg-muted/30">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {u.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {u.email}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                        u.platformAdmin
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-muted/50 text-muted-foreground"
                      )}
                    >
                      {u.platformAdmin ? "Platform Admin" : u.role}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </>
      ) : (
        <>
          {canManage && <MobileAssignmentRequests />}
          <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-card">
            <div className="p-4">
              <h3 className="text-sm font-semibold text-foreground mb-3">
                Society Members
              </h3>
              <div className="space-y-2">
                {(adminUsers?.members ?? []).map((m: any) => (
                  <div key={m._id} className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-border/60 hover:bg-muted/30">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {m.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        Flat {m.flat ?? ""} • {m.role}
                      </p>
                    </div>
                    {canManage && m.role !== "owner" ? (
                      <button
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-muted"
                        aria-label="Edit member"
                      >
                        <Edit className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </section>
        </>
      )}

      <div className="rounded-lg border border-border bg-muted/50 p-3">
        <p className="text-[11px] font-medium text-primary">
          {isPlatformAdmin
            ? "Platform Admin: Full access across all societies."
            : canManage
              ? "Society Admin: Full access within this society only."
              : "Resident: Read-only access."}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Bills and maintenance records older than 12 months can only be
          modified by a Platform Admin.
        </p>
      </div>
    </div>
  );
}

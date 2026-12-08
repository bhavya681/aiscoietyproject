"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  RefreshCw,
  Lock,
  Unlock,
  ChevronLeft,
  Users,
} from "lucide-react";

type FinancialPeriod = {
  _id: string;
  societyId: string;
  financialYear: string;
  month: number;
  periodStart: string;
  periodEnd: string;
  status: "open" | "locked";
  lockedAt: string | null;
  lockedBy: string | null;
  lockReason: string;
  overrideRequestedAt: string | null;
  overrideRequestedBy: string | null;
  overrideReason: string;
  overrideApprovedAt: string | null;
  overrideApprovedBy: string | null;
  overrideApprovalReason: string;
};

type OverrideRequest = {
  _id: string;
  societyId: string;
  financialPeriodId: string;
  requestedBy: { _id: string; name: string; email: string };
  requestedOperation: string;
  reason: string;
  affectedRecords: string[];
  status: "pending" | "approved" | "rejected" | "expired" | "used";
  reviewedBy: { _id: string; name: string; email: string } | null;
  reviewedAt: string | null;
  reviewReason: string;
  expiresAt: string;
  usedAt: string | null;
  useCount: number;
  maxUses: number;
  createdAt: string;
};

type SocietyFinancialsData = {
  society: {
    _id: string;
    name: string;
    slug: string;
  };
  periods: FinancialPeriod[];
  overrideRequests: OverrideRequest[];
};

function formatDate(dateStr: string | null) {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleString("en-IN", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatPeriod(period: FinancialPeriod) {
  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  return `${monthNames[period.month - 1]} ${period.financialYear.split("-")[0]}`;
}

function getStatusBadge(status: string) {
  const styles: Record<string, string> = {
    open: "bg-green-100 text-green-800",
    locked: "bg-red-100 text-red-800",
    pending: "bg-yellow-100 text-yellow-800",
    approved: "bg-blue-100 text-blue-800",
    rejected: "bg-gray-100 text-gray-800",
    expired: "bg-orange-100 text-orange-800",
    used: "bg-purple-100 text-purple-800",
  };
  return (
    <span className={`px-2 py-1 rounded-full text-xs font-medium ${styles[status] || "bg-gray-100 text-gray-800"}`}>
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export default function FinancialPeriodDetailPage({
  params,
}: {
  params: Promise<{ id: string; periodId: string }>;
}) {
  const [data, setData] = useState<SocietyFinancialsData | null>(null);
  const [period, setPeriod] = useState<FinancialPeriod | null>(null);
  const [periodOverrides, setPeriodOverrides] = useState<OverrideRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showLockModal, setShowLockModal] = useState(false);
  const [lockAction, setLockAction] = useState<"lock" | "unlock">("lock");
  const [lockReason, setLockReason] = useState("");

  useEffect(() => {
    loadData();
  }, [params]);

  async function loadData() {
    try {
      setLoading(true);
      const { id: societyId } = await params;
      const res = await fetch(`/api/platform/societies/${societyId}/financials`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to load financial data");
      }
      const json = await res.json();
      setData(json);

      const { periodId } = await params;
      const foundPeriod = json.periods.find((p: FinancialPeriod) => p._id === periodId);
      setPeriod(foundPeriod || null);
      setPeriodOverrides(
        json.overrideRequests.filter((r: OverrideRequest) => r.financialPeriodId === periodId)
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }

  async function handleLockUnlock(action: "lock" | "unlock", reason: string) {
    setSubmitting(true);
    try {
      const { id: societyId } = await params;
      const { periodId } = await params;
      const res = await fetch(`/api/platform/financial-periods/override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          societyId,
          periodId,
          action,
          reason,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || `Failed to ${action} period`);
      setShowLockModal(false);
      setLockReason("");
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : `Failed to ${action} period`);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center text-red-600">
        <p>{error}</p>
        <Link
          href="/main-admin/societies"
          className="mt-4 inline-block text-sm text-primary hover:underline"
        >
          ← Back to Societies
        </Link>
      </div>
    );
  }

  if (!data || !period) {
    return (
      <div className="p-6 text-center text-gray-500">
        <p>Financial period not found.</p>
      </div>
    );
  }

  const { _id: societyId } = data.society;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link
            href={`/main-admin/societies/${societyId}/financials`}
            className="text-sm text-gray-500 hover:underline mb-2 inline-block flex items-center gap-1"
          >
            <ChevronLeft className="h-4 w-4" /> Back to Financials
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">
            {formatPeriod(period)} - Financial Period
          </h1>
          <p className="text-gray-500">
            Society: {data.society.name}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={loadData}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 transition-colors hover:bg-gray-50"
            aria-label="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          <Link
            href={`/main-admin/societies/${societyId}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 transition-colors hover:bg-gray-50"
          >
            <Users className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* Period Status Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Status</p>
          <div className="flex items-center gap-2 mt-1">
            {getStatusBadge(period.status)}
            <span className="ml-2 text-sm font-medium text-gray-900">
              {period.status === "locked" ? "Locked" : "Open"}
            </span>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Period Range</p>
          <p className="mt-1 text-sm text-gray-900">
            {new Date(period.periodStart).toLocaleDateString("en-IN")} -{" "}
            {new Date(period.periodEnd).toLocaleDateString("en-IN")}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Financial Year</p>
          <p className="mt-1 text-sm font-semibold text-gray-900">
            {period.financialYear}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider">Month</p>
          <p className="mt-1 text-sm font-semibold text-gray-900">
            {period.month}
          </p>
        </div>
      </div>

      {/* Lock Details */}
      {period.status === "locked" && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">Lock Details</p>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Locked At:</span>
              <span className="text-gray-900">{formatDate(period.lockedAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Locked By:</span>
              <span className="text-gray-900">{period.lockedBy || "—"}</span>
            </div>
            {period.lockReason && (
              <div className="flex justify-between">
                <span className="text-gray-500">Reason:</span>
                <span className="text-gray-900 max-w-xs truncate" title={period.lockReason}>
                  {period.lockReason}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Override Status */}
      {period.overrideRequestedAt && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">Override Status</p>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Override State:</span>
              {getStatusBadge(
                period.overrideApprovedAt
                  ? "approved"
                  : period.overrideReason
                    ? "pending"
                    : "requested"
              )}
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Action:</span>
              <span className="text-gray-900">
                {period.overrideReason.replace(/_/g, " ")}
              </span>
            </div>
            {period.overrideApprovedAt && (
              <>
                <div className="flex justify-between">
                  <span className="text-gray-500">Approved At:</span>
                  <span className="text-gray-900">{formatDate(period.overrideApprovedAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Approved By:</span>
                  <span className="text-gray-900">{period.overrideApprovedBy}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">Approval Reason:</span>
                  <span className="text-gray-900 max-w-xs truncate" title={period.overrideApprovalReason}>
                    {period.overrideApprovalReason}
                  </span>
                </div>
              </>
            )}
            {period.overrideRequestedAt && !period.overrideApprovedAt && (
              <div className="flex justify-between">
                <span className="text-gray-500">Requested At:</span>
                <span className="text-gray-900">{formatDate(period.overrideRequestedAt)}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lock / Unlock Action */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900">
            {period.status === "locked" ? "Unlock Period" : "Lock Period"}
          </h3>
          <span className={`text-xs font-medium px-2 py-1 rounded-full ${period.status === "locked" ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800"}`}>
            {period.status === "locked" ? "Currently Locked" : "Currently Open"}
          </span>
        </div>
        <p className="text-sm text-gray-600 mb-4">
          {period.status === "locked"
            ? "Unlocking this period allows bill generation and modifications for this period."
            : "Locking this period prevents further changes. A platform admin override is required to modify locked periods."}
        </p>
        <button
          onClick={() => {
            setLockAction(period.status === "locked" ? "unlock" : "lock");
            setShowLockModal(true);
          }}
          className={`w-full flex items-center justify-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ${
            period.status === "locked"
              ? "border-green-200 bg-green-50 text-green-700 hover:bg-green-100"
              : "border-red-200 bg-red-50 text-red-700 hover:bg-red-100"
          }`}
        >
          {period.status === "locked" ? <Unlock className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          {period.status === "locked" ? "Unlock Period" : "Lock Period"}
        </button>
      </div>

      {/* Override Requests for this Period */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900">Override Requests</h3>
        </div>
        {periodOverrides.length === 0 ? (
          <p className="text-sm text-gray-500">No override requests for this period.</p>
        ) : (
          <div className="space-y-3">
            {periodOverrides.map((req) => (
              <div key={req._id} className="border border-gray-200 rounded-lg p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-gray-500 uppercase">
                    {req.requestedOperation.replace(/_/g, " ")}
                  </span>
                  {getStatusBadge(req.status)}
                </div>
                <p className="text-sm text-gray-900 mb-1">{req.reason}</p>
                <div className="flex items-center gap-4 text-xs text-gray-500">
                  <span>Requested by {req.requestedBy.name}</span>
                  <span>Status: {req.status.charAt(0).toUpperCase() + req.status.slice(1)}</span>
                  <span>Expires {formatDate(req.expiresAt)}</span>
                  <span>Usage: {req.useCount} / {req.maxUses}</span>
                </div>
                {req.reviewedBy && (
                  <div className="mt-2 text-xs text-gray-500">
                    Reviewed by {req.reviewedBy.name} - {req.reviewReason || "No reason"}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Lock / Unlock Confirmation Modal */}
      {showLockModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-md w-full">
            <div className="p-5 border-b">
              <h2 className="text-lg font-semibold text-gray-900">
                {lockAction === "lock" ? "Lock Financial Period" : "Unlock Financial Period"}
              </h2>
              <p className="text-sm text-gray-500 mt-1">
                {formatPeriod(period)} ({data.society.name})
              </p>
            </div>
            <div className="p-5 space-y-4">
              {lockAction === "lock" && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Lock Reason (required)
                  </label>
                  <textarea
                    value={lockReason}
                    onChange={(e) => setLockReason(e.target.value)}
                    rows={3}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary"
                    minLength={5}
                    placeholder="Enter reason for locking this period..."
                  ></textarea>
                </div>
              )}
            </div>
            <div className="p-4 border-t flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowLockModal(false);
                  setLockReason("");
                }}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  if (lockAction === "lock" && !lockReason.trim()) return;
                  handleLockUnlock(lockAction, lockReason);
                }}
                disabled={submitting || (lockAction === "lock" && !lockReason.trim())}
                className={`px-4 py-2 text-sm font-medium text-white rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                  lockAction === "lock"
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-green-600 hover:bg-green-700"
                }`}
              >
                {submitting ? "Processing..." : lockAction === "lock" ? "Lock Period" : "Unlock Period"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

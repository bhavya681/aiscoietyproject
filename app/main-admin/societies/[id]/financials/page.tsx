"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

type FinancialPeriod = {
  _id: string;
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

export default function SocietyFinancialsPage({ params }: { params: Promise<{ id: string }> }) {
  const [data, setData] = useState<SocietyFinancialsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"periods" | "overrides">("periods");
  const [selectedPeriod, setSelectedPeriod] = useState<FinancialPeriod | null>(null);
  const [showRequestModal, setShowRequestModal] = useState(false);
  const [requestForm, setRequestForm] = useState({
    operation: "",
    reason: "",
    maxUses: 1,
    expiresInHours: 24,
  });
  const [submitting, setSubmitting] = useState(false);

  const operations = [
    { value: "bill_generation", label: "Bill Generation" },
    { value: "bill_modification", label: "Bill Modification" },
    { value: "payment_recording", label: "Payment Recording" },
    { value: "payment_reversal", label: "Payment Reversal" },
    { value: "interest_calculation", label: "Interest Calculation" },
    { value: "interest_waiver", label: "Interest Waiver" },
    { value: "penalty_application", label: "Penalty Application" },
    { value: "penalty_waiver", label: "Penalty Waiver" },
    { value: "balance_restoration", label: "Balance Restoration" },
    { value: "financial_correction", label: "Financial Correction" },
  ];

  useEffect(() => {
    loadData();
  }, [params]);

  async function loadData() {
    try {
      setLoading(true);
      const { id } = await params;
      const res = await fetch(`/api/platform/societies/${id}/financials`);
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to load financial data");
      }
      const json = await res.json();
      setData(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOverride(periodId: string) {
    setSubmitting(true);
    try {
      const { id } = await params;
      const res = await fetch(`/api/platform/financial-periods/override/request`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          financialPeriodId: periodId,
          operation: requestForm.operation,
          reason: requestForm.reason,
          maxUses: requestForm.maxUses,
          expiresInHours: requestForm.expiresInHours,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to submit request");
      setShowRequestModal(false);
      setRequestForm({ operation: "", reason: "", maxUses: 1, expiresInHours: 24 });
      await loadData();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to submit request");
    } finally {
      setSubmitting(false);
    }
  }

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
      "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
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
      </div>
    );
  }

  if (!data) {
    return null;
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/main-admin/societies" className="text-sm text-gray-500 hover:underline mb-2 inline-block">
            ← Back to Societies
          </Link>
          <h1 className="text-2xl font-bold text-gray-900">{data.society.name} - Financial Management</h1>
          <p className="text-gray-500">Financial periods, locks, and override requests</p>
        </div>
      </div>

      <div className="border-b border-gray-200">
        <nav className="flex gap-4" aria-label="Financial tabs">
          <button
            onClick={() => setActiveTab("periods")}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
              activeTab === "periods"
                ? "border-primary text-primary"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            Financial Periods
          </button>
          <button
            onClick={() => setActiveTab("overrides")}
            className={`px-4 py-2 text-sm font-medium rounded-t-lg border-b-2 transition-colors ${
              activeTab === "overrides"
                ? "border-primary text-primary"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            Override Requests
          </button>
        </nav>
      </div>

      {activeTab === "periods" && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Period</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Financial Year</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Period Range</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Status</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Locked At</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Locked By</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Lock Reason</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Override Status</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {data.periods.map((period) => (
                <tr key={period._id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium">{formatPeriod(period)}</td>
                  <td className="px-4 py-3">{period.financialYear}</td>
                  <td className="px-4 py-3">
                    {new Date(period.periodStart).toLocaleDateString("en-IN")} -{" "}
                    {new Date(period.periodEnd).toLocaleDateString("en-IN")}
                  </td>
                  <td className="px-4 py-3">{getStatusBadge(period.status)}</td>
                  <td className="px-4 py-3">{formatDate(period.lockedAt)}</td>
                  <td className="px-4 py-3">{period.lockedBy || "—"}</td>
                  <td className="px-4 py-3 max-w-xs truncate">{period.lockReason || "—"}</td>
                  <td className="px-4 py-3">
                    {period.overrideRequestedAt ? (
                      <>
                        {getStatusBadge(
                          period.overrideApprovedAt
                            ? "approved"
                            : period.overrideReason
                            ? "pending"
                            : "requested"
                        )}
                        <p className="text-xs text-gray-500 mt-1">
                          {period.overrideApprovedAt
                            ? `Approved by ${period.overrideApprovedBy}`
                            : period.overrideReason
                            ? `Requested by ${period.overrideRequestedBy}`
                            : "No override"}
                        </p>
                      </>
                    ) : (
                      <span className="text-gray-400">None</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {period.status === "locked" && (
                      <button
                        onClick={() => {
                          setSelectedPeriod(period);
                          setShowRequestModal(true);
                        }}
                        className="text-primary hover:underline text-sm"
                      >
                        Request Override
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "overrides" && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Period</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Operation</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Requested By</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Reason</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Status</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Reviewed By</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Expires</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Usage</th>
                <th className="px-4 py-3 text-left font-medium text-gray-500">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {data.overrideRequests.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-gray-500">
                    No override requests found.
                  </td>
                </tr>
              ) : (
                data.overrideRequests.map((req) => (
                  <tr key={req._id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      {data.periods
                        .filter((p) => p._id === req.financialPeriodId)
                        .map((p) => formatPeriod(p))
                        .join(", ") || req.financialPeriodId}
                    </td>
                    <td className="px-4 py-3">{req.requestedOperation.replace("_", " ")}</td>
                    <td className="px-4 py-3">{req.requestedBy.name} ({req.requestedBy.email})</td>
                    <td className="px-4 py-3 max-w-xs truncate" title={req.reason}>{req.reason}</td>
                    <td className="px-4 py-3">{getStatusBadge(req.status)}</td>
                    <td className="px-4 py-3">
                      {req.reviewedBy ? `${req.reviewedBy.name} (${req.reviewedBy.email})` : "—"}
                    </td>
                    <td className="px-4 py-3">{formatDate(req.expiresAt)}</td>
                    <td className="px-4 py-3">{req.useCount} / {req.maxUses}</td>
                    <td className="px-4 py-3">{formatDate(req.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {showRequestModal && selectedPeriod && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="p-4 border-b">
              <h2 className="text-lg font-semibold">Request Override for {formatPeriod(selectedPeriod)}</h2>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Operation</label>
                <select
                  value={requestForm.operation}
                  onChange={(e) => setRequestForm({ ...requestForm, operation: e.target.value })}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                >
                  <option value="">Select operation</option>
                  {operations.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Reason (min 10 chars)</label>
                <textarea
                  value={requestForm.reason}
                  onChange={(e) => setRequestForm({ ...requestForm, reason: e.target.value })}
                  rows={3}
                  className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary"
                  required
                  minLength={10}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Max Uses</label>
                  <input
                    type="number"
                    value={requestForm.maxUses}
                    onChange={(e) => setRequestForm({ ...requestForm, maxUses: parseInt(e.target.value) || 1 })}
                    min={1}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Expires In (hours)</label>
                  <input
                    type="number"
                    value={requestForm.expiresInHours}
                    onChange={(e) => setRequestForm({ ...requestForm, expiresInHours: parseInt(e.target.value) || 24 })}
                    min={1}
                    max={168}
                    className="w-full border border-gray-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>
              </div>
            </div>
            <div className="p-4 border-t flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowRequestModal(false);
                  setRequestForm({ operation: "", reason: "", maxUses: 1, expiresInHours: 24 });
                }}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                onClick={() => handleRequestOverride(selectedPeriod._id)}
                disabled={submitting || !requestForm.operation || requestForm.reason.length < 10}
                className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-md hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? "Submitting..." : "Submit Request"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
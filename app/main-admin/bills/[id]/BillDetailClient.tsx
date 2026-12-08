"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  Edit,
  X,
  DollarSign,
  FileText,
} from "lucide-react";

import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import StatCard from "@/app/components/main-admin/StatCard";

type BillDetail = {
  _id: string;
  billNumber: string;
  societyId: string;
  societyName: string;
  societySlug: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  flat: string;
  billingPeriod: string;
  financialYear: string;
  principalPaise: number;
  paidPrincipalPaise: number;
  outstandingPrincipalPaise: number;
  interestPaise: number;
  paidInterestPaise: number;
  waivedInterestPaise: number;
  penaltyPaise: number;
  paidPenaltyPaise: number;
  waivedPenaltyPaise: number;
  totalPayablePaise: number;
  outstandingPaise: number;
  status: string;
  paymentStatus: string;
  dueDate: string;
  issueDate: string;
  reason: string;
  createdBy: string | null;
  source: string;
  cancelledAt: string | null;
  cancellationReason: string;
  createdAt: string;
  updatedAt: string;
};

type BillDetailClientProps = {
  initialBill: BillDetail;
  billId: string;
};

export default function BillDetailClient({ initialBill, billId }: BillDetailClientProps) {
  const [bill, setBill] = useState<BillDetail | null>(initialBill);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<{
    amount: string;
    dueDate: string;
    reason: string;
    status: string;
  }>({
    amount: formatINRFromPaise(initialBill.principalPaise),
    dueDate: initialBill.dueDate ? new Date(initialBill.dueDate).toISOString().slice(0, 10) : "",
    reason: initialBill.reason,
    status: initialBill.status,
  });

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch(`/api/billing/${billId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: form.amount,
          dueDate: form.dueDate,
          reason: form.reason,
          status: form.status,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to update bill");
      setBill((b) => {
        if (!b) return b;
        const newPrincipal = Math.round(parseFloat(form.amount) * 100);
        return {
          ...b,
          principalPaise: newPrincipal,
          dueDate: form.dueDate,
          reason: form.reason,
          status: form.status,
          totalPayablePaise: newPrincipal + b.interestPaise + b.penaltyPaise,
          outstandingPaise:
            newPrincipal - b.paidPrincipalPaise +
            Math.max(0, b.interestPaise - b.paidInterestPaise - b.waivedInterestPaise) +
            Math.max(0, b.penaltyPaise - b.paidPenaltyPaise - b.waivedPenaltyPaise),
        };
      });
      setEditing(false);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to update bill");
    } finally {
      setSaving(false);
    }
  }

  if (!bill) {
    return (
      <div className="p-6 text-center text-red-600">
        <p>Bill not found.</p>
        <Link
          href="/main-admin/bills"
          className="mt-4 inline-block text-sm text-primary hover:underline"
        >
          ← Back to Bills
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 lg:space-y-8">
      <div className="flex items-center justify-between">
        <Link
          href="/main-admin/bills"
          className="text-sm text-gray-500 hover:underline mb-2 inline-block flex items-center gap-1"
        >
          <ChevronLeft className="h-4 w-4" /> Back to Bills
        </Link>
        <div className="flex items-center gap-2">
          {bill.status === "paid" ? (
            <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium bg-emerald-100 text-emerald-800">
              Paid
            </span>
          ) : (
            <button
              onClick={() => setEditing(!editing)}
              disabled={saving}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
            >
              {editing ? <X className="h-3.5 w-3.5" /> : <Edit className="h-3.5 w-3.5" />}
              {editing ? "Cancel" : "Edit Bill"}
            </button>
          )}
        </div>
      </div>

      {editing && (
        <section className="rounded-2xl border border-border/80 bg-card shadow-card">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Edit Bill</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Update bill details for {bill.billNumber}
            </p>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Bill Number</p>
                <p className="mt-1 font-medium text-foreground">{bill.billNumber}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Amount (₹)</p>
                <input
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Due Date</p>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Status</p>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="draft">Draft</option>
                  <option value="issued">Issued</option>
                  <option value="partially_paid">Partially Paid</option>
                  <option value="paid">Paid</option>
                  <option value="overdue">Overdue</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div className="lg:col-span-3">
                <p className="text-xs font-medium text-muted-foreground">Reason</p>
                <textarea
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  rows={3}
                  className="mt-1 block w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setEditing(false);
                  setForm({
                    amount: formatINRFromPaise(bill.principalPaise),
                    dueDate: bill.dueDate ? new Date(bill.dueDate).toISOString().slice(0, 10) : "",
                    reason: bill.reason,
                    status: bill.status,
                  });
                }}
                className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-md hover:bg-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={saving}
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-2 text-sm font-medium text-white bg-primary rounded-md hover:bg-primary/90 disabled:opacity-70 disabled:cursor-not-allowed"
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Bill Number" value={bill.billNumber} icon={<FileText className="h-5 w-5 text-primary" />} />
        <StatCard label="Amount" value={formatINRFromPaise(bill.principalPaise)} detail="Principal" icon={<DollarSign className="h-5 w-5 text-amber-500" />} />
        <StatCard label="Outstanding" value={formatINRFromPaise(bill.outstandingPaise)} detail="Unpaid balance" icon={<DollarSign className="h-5 w-5 text-destructive" />} />
        <StatCard label="Interest" value={formatINRFromPaise(bill.interestPaise)} icon={<DollarSign className="h-5 w-5 text-blue-500" />} />
        <StatCard label="Penalty" value={formatINRFromPaise(bill.penaltyPaise)} icon={<DollarSign className="h-5 w-5 text-orange-500" />} />
        <StatCard label="Total Payable" value={formatINRFromPaise(bill.totalPayablePaise)} icon={<DollarSign className="h-5 w-5 text-emerald-500" />} />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-border/80 bg-card shadow-card lg:col-span-2">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Bill Details</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Complete billing information</p>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Society</p>
                <p className="mt-1 font-medium text-foreground">
                  {bill.societyName} ({bill.societySlug})
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Resident</p>
                <p className="mt-1 font-medium text-foreground">
                  {bill.userName || "—"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">{bill.userEmail || "—"}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Flat</p>
                <p className="mt-1 font-medium text-foreground">{bill.flat || "—"}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Billing Period</p>
                <p className="mt-1 font-medium text-foreground">{bill.billingPeriod}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Financial Year</p>
                <p className="mt-1 font-medium text-foreground">{bill.financialYear}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Status</p>
                <p className="mt-1 font-medium text-foreground capitalize">
                  {bill.status.replace(/_/g, " ")}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Payment Status</p>
                <p className="mt-1 font-medium text-foreground capitalize">
                  {bill.paymentStatus.replace(/_/g, " ")}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Issue Date</p>
                <p className="mt-1 font-medium text-foreground">{formatDate(bill.issueDate)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Due Date</p>
                <p className="mt-1 font-medium text-foreground">{formatDate(bill.dueDate)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Created At</p>
                <p className="mt-1 font-medium text-foreground">{formatDate(bill.createdAt)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Last Updated</p>
                <p className="mt-1 font-medium text-foreground">{formatDate(bill.updatedAt)}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-border/80 bg-card shadow-card">
          <div className="border-b border-border/70 px-5 py-4">
            <h2 className="text-sm font-medium text-foreground">Amount Breakdown</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">Principal, interest, penalty, and payments</p>
          </div>
          <div className="p-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Principal</p>
                <p className="mt-1 font-medium text-foreground">{formatINRFromPaise(bill.principalPaise)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Paid: {formatINRFromPaise(bill.paidPrincipalPaise)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Interest</p>
                <p className="mt-1 font-medium text-foreground">{formatINRFromPaise(bill.interestPaise)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Paid: {formatINRFromPaise(bill.paidInterestPaise)} • Waived: {formatINRFromPaise(bill.waivedInterestPaise)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Penalty</p>
                <p className="mt-1 font-medium text-foreground">{formatINRFromPaise(bill.penaltyPaise)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Paid: {formatINRFromPaise(bill.paidPenaltyPaise)} • Waived: {formatINRFromPaise(bill.waivedPenaltyPaise)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Outstanding Principal</p>
                <p className="mt-1 font-medium text-foreground">{formatINRFromPaise(bill.outstandingPrincipalPaise)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Outstanding</p>
                <p className="mt-1 font-medium text-foreground">{formatINRFromPaise(bill.outstandingPaise)}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total Payable</p>
                <p className="mt-1 font-medium text-foreground">{formatINRFromPaise(bill.totalPayablePaise)}</p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

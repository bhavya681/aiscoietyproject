"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, ReceiptText } from "lucide-react";

import { apiFetch } from "@/app/lib/api";
import { billingPeriodFromDate } from "@/app/lib/billingRules";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDate } from "@/app/lib/types";
import EmptyState from "@/app/components/ui/EmptyState";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { TableSkeleton } from "@/app/components/ui/LoadingSkeleton";

const INPUT_CLASS =
  "h-10 w-full rounded-[10px] border border-input bg-card px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10";

type MemberOption = {
  _id: string;
  name: string;
  flat?: string;
};

type Bill = {
  _id: string;
  id: string;
  billNumber: string;
  billingPeriod: string;
  flat: string;
  dueDate: string | null;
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
  reason: string;
  source: string;
  createdAt: string | null;
};

type GenerateResponse = {
  success: boolean;
  preview: boolean;
  eligible: unknown[];
  created: Bill[];
  skipped: { name?: string; reason: string }[];
  totalAmountPaise: number;
  replayed: boolean;
  idempotencyKey: string;
  message: string;
};

type BillingListResponse = {
  success: boolean;
  bills: Bill[];
  total: number;
  page: number;
  limit: number;
  message: string;
};

type PricingPlanOption = {
  _id: string;
  name: string;
  status: "draft" | "active" | "inactive";
  currentVersionNumber?: number;
};

function billVariant(status: string) {
  if (status === "paid") {
    return "success" as const;
  }

  if (status === "cancelled" || status === "overdue") {
    return "danger" as const;
  }

  if (status === "partially_paid") {
    return "warning" as const;
  }

  return "info" as const;
}

function Message({
  tone,
  text,
}: {
  tone: "error" | "success";
  text: string;
}) {
  const isError = tone === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      className={`flex items-start gap-2 rounded-lg px-3 py-2 text-[11px] ${
        isError
          ? "bg-destructive/10 text-destructive"
          : "bg-emerald/10 text-emerald"
      }`}
    >
      {isError ? (
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      ) : (
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      )}
      <span>{text}</span>
    </div>
  );
}

export default function BillingPanel({
  members,
  onRefresh,
}: {
  members: MemberOption[];
  onRefresh?: () => void | Promise<void>;
}) {
  const [billingPeriod, setBillingPeriod] = useState(() =>
    billingPeriodFromDate(new Date())
  );
  const [amount, setAmount] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [reason, setReason] = useState("");
  const [reasonCustom, setReasonCustom] = useState("");
  const [showReasonCustom, setShowReasonCustom] = useState(false);
  const [societyLevel, setSocietyLevel] = useState(false);
  const [usePricing, setUsePricing] = useState(true);
  const [pricingPlanId, setPricingPlanId] = useState("");
  const [pricingPlans, setPricingPlans] = useState<PricingPlanOption[]>([]);
  const [pricingLoading, setPricingLoading] = useState(true);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [allMembers, setAllMembers] = useState(true);
  const [preview, setPreview] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [previewData, setPreviewData] = useState<GenerateResponse | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [total, setTotal] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [listLoading, setListLoading] = useState(true);
  const [listLoaded, setListLoaded] = useState(false);
  const [listError, setListError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [filterPeriodDraft, setFilterPeriodDraft] = useState("");
  const [filterStatusDraft, setFilterStatusDraft] = useState("");
  const [filterPeriod, setFilterPeriod] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const [editing, setEditing] = useState<Bill | null>(null);
  const [editAmount, setEditAmount] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editReason, setEditReason] = useState("");
  const [editStatus, setEditStatus] = useState("issued");
  const [savingEdit, setSavingEdit] = useState(false);

  const activePricingPlans = pricingPlans.filter((plan) => plan.status === "active");
  const pricingEnabled = !societyLevel && usePricing;

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ plans: PricingPlanOption[] }>("/admin/maintenance/pricing")
      .then((data) => {
        if (cancelled) return;
        const plans = Array.isArray(data.plans) ? data.plans : [];
        setPricingPlans(plans);
        const active = plans.find((plan) => plan.status === "active");
        if (active) setPricingPlanId((current) => current || active._id);
      })
      .catch(() => {
        if (!cancelled) setPricingPlans([]);
      })
      .finally(() => {
        if (!cancelled) setPricingLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setListError("");
      setListLoaded(false);

      try {
        const params = new URLSearchParams({
          all: "1",
        });

        if (filterPeriod) {
          params.set("billingPeriod", filterPeriod);
        }

        if (filterStatus) {
          params.set("status", filterStatus);
        }

        const data = await apiFetch<BillingListResponse>(
          `/billing?${params}`
        );

        if (cancelled) {
          return;
        }

        setBills(data.bills);
        setTotal(data.total);
        setListLoaded(true);
      } catch (caught) {
        if (!cancelled) {
          setBills([]);
          setListError(
            caught instanceof Error
              ? caught.message
              : "Could not load bills."
          );
        }
      } finally {
        if (!cancelled) {
          setListLoading(false);
        }
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [filterPeriod, filterStatus, refreshKey]);

  function openEdit(bill: Bill) {
    setEditing(bill);
    setEditAmount((bill.principalPaise / 100).toString());
    setEditDueDate(bill.dueDate ? String(bill.dueDate).slice(0, 10) : "");
    setEditReason(bill.reason || "");
    setEditStatus(bill.status || "issued");
    setError("");
    setNotice("");
  }

  async function handleSaveEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    if (!editReason.trim()) {
      setError("Reason is required when editing a bill.");
      return;
    }
    setSavingEdit(true);
    setError("");
    setNotice("");
    try {
      const result = await apiFetch<{ bill: Bill; message: string }>(`/billing/${editing._id}`, {
        method: "PATCH",
        body: {
          amount: Number(editAmount),
          dueDate: editDueDate,
          reason: editReason.trim(),
          status: editStatus,
        },
      });
      setNotice(result.message || "Bill updated.");
      setEditing(null);
      setRefreshKey((c) => c + 1);
      setListLoading(true);
      if (onRefresh) await onRefresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update bill.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleGenerate(event: React.FormEvent) {
    event.preventDefault();

    if (pricingEnabled && activePricingPlans.length === 0) {
      setError("Create and activate a maintenance pricing plan before using automatic pricing.");
      return;
    }
    if (!pricingEnabled && (!amount || Number(amount) <= 0)) {
      setError("Enter a valid amount for manual billing.");
      return;
    }

    setGenerating(true);
    setError("");
    setNotice("");
    setPreviewData(null);

    try {
      const idempotencyKey =
        globalThis.crypto?.randomUUID?.() ??
        `${Date.now()}-${Math.random().toString(16).slice(2)}`;

      const result = await apiFetch<GenerateResponse>("/billing/generate", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: {
          billingPeriod,
          ...(pricingEnabled ? {} : { amount }),
          dueDate,
          reason: reason === "other" ? reasonCustom.trim() : reason,
          memberIds: societyLevel ? undefined : (allMembers ? undefined : selectedMemberIds),
          preview,
          societyLevel,
          usePricing: pricingEnabled,
          pricingPlanId: pricingEnabled ? pricingPlanId : undefined,
          pricingDate: pricingEnabled ? `${billingPeriod}-01T00:00:00.000Z` : undefined,
        },
      });

      setPreviewData(result);
      setNotice(result.message);
      setRefreshKey((current) => current + 1);
      setListLoading(true);

      if (onRefresh) {
        await onRefresh();
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not generate bills."
      );
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleGenerate}
        className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6"
      >
        <div className="flex items-center gap-2">
          <ReceiptText className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-medium text-foreground">
            Generate monthly bills
          </h2>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Create a bill for every active member, or target one resident. Existing
          bills for the same period are skipped.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-foreground">
              Billing period
            </span>
            <input
              type="month"
              value={billingPeriod}
              onChange={(event) => setBillingPeriod(event.target.value)}
              required
              className={INPUT_CLASS}
            />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-foreground">
              Amount (₹)
            </span>
            <input
              type="number"
              min={1}
              step={0.01}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required={!pricingEnabled}
              disabled={pricingEnabled}
              className={INPUT_CLASS}
            />
            {pricingEnabled && (
              <span className="mt-1 block text-[10px] text-muted-foreground">
                Calculated per flat from the selected plan.
              </span>
            )}
          </label>

          <div className="block sm:col-span-2 xl:col-span-2">
            <div className="flex items-center justify-between gap-2">
              <span className="mb-1.5 block text-xs font-medium text-foreground">Pricing method</span>
              <Link href="/admin/maintenance/pricing" className="text-[11px] text-primary underline underline-offset-2">
                Manage rules
              </Link>
            </div>
            <label className="flex min-h-10 items-center gap-2 rounded-[10px] border border-input bg-card px-3 text-xs text-foreground">
              <input
                type="checkbox"
                checked={usePricing}
                disabled={societyLevel || pricingLoading}
                onChange={(event) => setUsePricing(event.target.checked)}
                className="h-3.5 w-3.5 accent-primary"
              />
              Use active flat-wise pricing rules
            </label>
            {pricingEnabled && (
              <select
                value={pricingPlanId}
                onChange={(event) => setPricingPlanId(event.target.value)}
                disabled={pricingLoading || activePricingPlans.length === 0}
                className={`mt-2 ${INPUT_CLASS}`}
                aria-label="Pricing plan"
              >
                {activePricingPlans.length === 0 ? (
                  <option value="">No active pricing plan</option>
                ) : (
                  activePricingPlans.map((plan) => (
                    <option key={plan._id} value={plan._id}>
                      {plan.name} · v{plan.currentVersionNumber ?? 1}
                    </option>
                  ))
                )}
              </select>
            )}
            {societyLevel ? (
              <p className="mt-1 text-[10px] text-muted-foreground">Society-level bills use one manual amount.</p>
            ) : activePricingPlans.length === 0 && !pricingLoading ? (
              <p className="mt-1 text-[10px] text-amber-600">No active plan. Create one or switch to manual amount.</p>
            ) : null}
          </div>

          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-foreground">
              Due date
            </span>
            <input
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              required
              className={INPUT_CLASS}
            />
          </label>

          <label className="block sm:col-span-2 xl:col-span-2">
            <span className="mb-1.5 block text-xs font-medium text-foreground">
              Reason / description <span className="text-destructive">*</span>
            </span>
            <select
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                setShowReasonCustom(event.target.value === "other");
                if (event.target.value !== "other") setReasonCustom("");
              }}
              required
              className={INPUT_CLASS}
            >
              <option value="">Select a reason</option>
              <option value="Monthly maintenance">Monthly maintenance</option>
              <option value="Quarterly maintenance">Quarterly maintenance</option>
              <option value="Late fee / penalty">Late fee / penalty</option>
              <option value="Water charges">Water charges</option>
              <option value="Electricity charges">Electricity charges</option>
              <option value="Repair &amp; maintenance fund">Repair &amp; maintenance fund</option>
              <option value="Sinking fund">Sinking fund</option>
              <option value="other">Other (type below)</option>
            </select>
            {showReasonCustom && (
              <input
                type="text"
                value={reasonCustom}
                onChange={(event) => setReasonCustom(event.target.value)}
                placeholder="Enter custom reason"
                className="mt-2 w-full rounded-[10px] border border-input bg-card px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
                maxLength={500}
              />
            )}
            <p className="mt-1 text-[11px] text-muted-foreground">
              {showReasonCustom && !reasonCustom
                ? "Please enter a custom reason."
                : !showReasonCustom && !reason
                ? "Please select a reason."
                : "Max 500 characters."}
            </p>
          </label>

          <div className="block xl:col-span-2">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="block text-xs font-medium text-foreground">Members</span>
              <div className="flex gap-2 text-[11px]">
                <button type="button" className="text-primary underline" onClick={() => { setAllMembers(true); setSelectedMemberIds([]); }}>All</button>
                <button type="button" className="text-primary underline" onClick={() => { setAllMembers(false); setSelectedMemberIds(members.map(m=>m._id)); }}>Select all</button>
                <button type="button" className="text-muted-foreground underline" onClick={() => { setAllMembers(false); setSelectedMemberIds([]); }}>Clear</button>
              </div>
            </div>
            <div className="max-h-40 overflow-auto rounded-[10px] border border-input bg-card p-2 text-xs">
              <label className="mb-2 flex items-center gap-2 font-medium">
                <input type="checkbox" checked={allMembers} onChange={(e)=>{ setAllMembers(e.target.checked); if(e.target.checked) setSelectedMemberIds([]); }} />
                All active members ({members.length})
              </label>
              {!allMembers && members.map((member) => (
                <label key={member._id} className="flex items-center gap-2 py-1">
                  <input type="checkbox" checked={selectedMemberIds.includes(member._id)} onChange={() => setSelectedMemberIds((prev)=> prev.includes(member._id)? prev.filter(x=>x!==member._id):[...prev, member._id])} />
                  <span>{member.name}{member.flat ? ` (${member.flat})` : ""}</span>
                </label>
              ))}
              {!allMembers && members.length === 0 && <p className="text-muted-foreground">No active members.</p>}
            </div>
          </div>

          <label className="flex h-10 items-center gap-2 self-end rounded-[10px] border border-border bg-card px-3 text-xs text-foreground">
            <input
              type="checkbox"
              checked={preview}
              onChange={(event) => setPreview(event.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            Preview only
          </label>
          <label className="flex h-10 items-center gap-2 self-end rounded-[10px] border border-border bg-card px-3 text-xs text-foreground">
            <input
              type="checkbox"
              checked={societyLevel}
              onChange={(event) => setSocietyLevel(event.target.checked)}
              className="h-3.5 w-3.5 accent-primary"
            />
            Society-level mutual expense (not per member)
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-muted-foreground">
            Amounts are stored as integer paise on the server.
          </p>
          <button
            type="submit"
            disabled={
              generating ||
              (!societyLevel && !allMembers && selectedMemberIds.length === 0) ||
              (pricingEnabled && activePricingPlans.length === 0) ||
              (!pricingEnabled && (!amount || Number(amount) <= 0)) ||
              (reason === "other" ? !reasonCustom.trim() : !reason)
            }
            className="inline-flex h-10 items-center justify-center rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {generating
              ? "Working..."
              : preview
                ? "Preview bills"
                : "Generate bills"}
          </button>
        </div>

        {error && (
          <div className="mt-4">
            <Message tone="error" text={error} />
          </div>
        )}
        {notice && (
          <div className="mt-4">
            <Message tone="success" text={notice} />
          </div>
        )}

        {previewData && (
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
              <p className="text-[11px] text-muted-foreground">Eligible</p>
              <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                {previewData.eligible.length}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
              <p className="text-[11px] text-muted-foreground">Total amount</p>
              <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                {formatINRFromPaise(previewData.totalAmountPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
              <p className="text-[11px] text-muted-foreground">Skipped</p>
              <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                {previewData.skipped.length}
              </p>
            </div>
            {previewData.skipped.length > 0 && (
              <ul className="space-y-1 text-[11px] text-muted-foreground sm:col-span-3">
                {previewData.skipped.map((item, index) => (
                  <li key={`${item.name ?? "member"}-${index}`}>
                    {item.name ?? "A member"}: {item.reason}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </form>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          setListLoading(true);
          setFilterPeriod(filterPeriodDraft.trim());
          setFilterStatus(filterStatusDraft.trim());
          setRefreshKey((current) => current + 1);
        }}
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-card"
      >
        <label className="min-w-[180px] flex-1">
          <span className="mb-1.5 block text-[11px] font-medium text-muted-foreground">
            Billing period
          </span>
          <input
            type="month"
            value={filterPeriodDraft}
            onChange={(event) => setFilterPeriodDraft(event.target.value)}
            placeholder="YYYY-MM"
            className={INPUT_CLASS}
          />
        </label>
        <label className="min-w-[150px] flex-1">
          <span className="mb-1.5 block text-[11px] font-medium text-muted-foreground">
            Status
          </span>
          <select
            value={filterStatusDraft}
            onChange={(event) => setFilterStatusDraft(event.target.value)}
            className={INPUT_CLASS}
          >
            <option value="">All statuses</option>
            <option value="issued">Issued</option>
            <option value="unpaid">Unpaid</option>
            <option value="partially_paid">Partially paid</option>
            <option value="paid">Paid</option>
            <option value="cancelled">Cancelled</option>
            <option value="overdue">Overdue</option>
          </select>
        </label>
        <button
          type="submit"
          className="h-9 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          Apply filters
        </button>
        {(filterPeriod || filterStatus) && (
          <button
            type="button"
            onClick={() => {
              setListLoading(true);
              setFilterPeriod("");
              setFilterStatus("");
              setFilterPeriodDraft("");
              setFilterStatusDraft("");
              setRefreshKey((current) => current + 1);
            }}
            className="h-9 rounded-[10px] px-3 text-xs text-muted-foreground transition-colors hover:bg-muted"
          >
            Clear
          </button>
        )}
      </form>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <div className="flex flex-col gap-3 border-b border-border/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-medium text-foreground">All bills</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Every generated bill. Click a row to edit amount, due date, status, or reason.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
              {total} total
            </span>
            {bills.length > 0 && (
              <div className="flex gap-3 text-xs text-muted-foreground">
                <span>Billed {formatINRFromPaise(bills.reduce((s, b) => s + Number(b.totalPayablePaise ?? 0), 0))}</span>
                <span className="text-emerald-500">Collected {formatINRFromPaise(bills.reduce((s, b) => s + Number((b.paidPrincipalPaise ?? 0) + (b.paidInterestPaise ?? 0) + (b.paidPenaltyPaise ?? 0)), 0))}</span>
                <span className="text-destructive">Outstanding {formatINRFromPaise(bills.reduce((s, b) => s + Number(b.outstandingPaise ?? 0), 0))}</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => { setListLoading(true); setRefreshKey((c)=>c+1); }}
              className="h-8 rounded-[8px] border border-border bg-card px-3 text-[11px] text-foreground hover:bg-muted"
            >
              Refresh
            </button>
          </div>
        </div>

        {listError && (
          <div className="border-b border-destructive/20 bg-destructive/[0.06] px-5 py-3">
            <Message tone="error" text={listError} />
          </div>
        )}

        {listLoading ? (
          <TableSkeleton rows={4} />
        ) : listLoaded && bills.length === 0 ? (
          <EmptyState icon={<ReceiptText className="h-5 w-5" />} title="No bills found" description="Generate a monthly bill using the form above, or clear filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left">
              <thead>
                <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                  <th className="px-5 py-3">Bill</th>
                  <th className="px-5 py-3">Period</th>
                  <th className="px-5 py-3">Flat</th>
                  <th className="px-5 py-3">Amount</th>
                  <th className="px-5 py-3">Due</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Reason</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-[13px]">
                {bills.map((bill) => (
                  <tr key={bill._id} className="transition-colors hover:bg-muted/25 cursor-pointer" onClick={() => openEdit(bill)}>
                    <td className="px-5 py-3.5"><p className="font-medium text-foreground">{bill.billNumber}</p><p className="text-[11px] text-muted-foreground">{bill.paymentStatus}</p></td>
                    <td className="px-5 py-3.5 text-muted-foreground">{bill.billingPeriod}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{bill.flat || ""}</td>
                    <td className="px-5 py-3.5 font-medium text-foreground tabular-nums">{formatINRFromPaise(bill.totalPayablePaise)}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{formatDate(bill.dueDate)}</td>
                    <td className="px-5 py-3.5"><StatusBadge variant={billVariant(bill.status)} size="sm">{bill.status}</StatusBadge></td>
                    <td className="px-5 py-3.5 text-muted-foreground max-w-[220px] truncate" title={bill.reason || ""}>{bill.reason || ""}</td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex flex-wrap justify-end gap-2">
                        <Link href={`/maintenance/invoice/${bill._id}`} onClick={(event) => event.stopPropagation()} className="rounded-md border border-primary/30 px-2.5 py-1.5 text-[11px] font-medium text-primary hover:bg-primary/10">Invoice</Link>
                        <a href={`/api/maintenance/invoice/${bill._id}/pdf`} onClick={(event) => event.stopPropagation()} className="rounded-md border border-border px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted">PDF</a>
                        <button type="button" onClick={(e) => { e.stopPropagation(); openEdit(bill); }} className="rounded-md border border-border px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-muted">Edit</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {editing && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-5 shadow-xl max-h-[90vh] overflow-auto">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-medium text-foreground">Edit bill</h3>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{editing.billNumber} · {editing.billingPeriod}</p>
                </div>
                <button type="button" onClick={() => setEditing(null)} className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted">Close</button>
              </div>
              <form onSubmit={handleSaveEdit} className="mt-4 space-y-3">
                <label className="block"><span className="mb-1 block text-xs font-medium text-foreground">Amount (₹)</span><input type="number" min={1} step={0.01} value={editAmount} onChange={(e)=>setEditAmount(e.target.value)} required className={INPUT_CLASS} /></label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-foreground">Due date</span><input type="date" value={editDueDate} onChange={(e)=>setEditDueDate(e.target.value)} required className={INPUT_CLASS} /></label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-foreground">Status</span>
                  <select value={editStatus} onChange={(e)=>setEditStatus(e.target.value)} className={INPUT_CLASS}>
                    <option value="draft">Draft</option><option value="issued">Issued</option><option value="partially_paid">Partially paid</option><option value="paid">Paid</option><option value="overdue">Overdue</option><option value="cancelled">Cancelled</option>
                  </select>
                </label>
                <label className="block"><span className="mb-1 block text-xs font-medium text-foreground">Reason <span className="text-destructive">*</span></span><textarea value={editReason} onChange={(e)=>setEditReason(e.target.value)} required rows={3} maxLength={500} className="w-full rounded-[10px] border border-input bg-card px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10 resize-none" placeholder="Why was this bill created/changed?" /></label>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setEditing(null)} className="h-9 rounded-[10px] border border-border px-4 text-xs text-foreground hover:bg-muted">Cancel</button>
                  <button type="submit" disabled={savingEdit || !editReason.trim()} className="h-9 rounded-[10px] bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">{savingEdit ? "Saving..." : "Save changes"}</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

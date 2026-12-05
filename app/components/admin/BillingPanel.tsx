"use client";

import { useEffect, useState } from "react";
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
const PAGE_SIZE = 10;

type MemberOption = {
  _id: string;
  name: string;
  flat?: string;
};

type Bill = {
  _id: string;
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
  totalPayablePaise: number;
  status: string;
  paymentStatus: string;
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
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [allMembers, setAllMembers] = useState(true);
  const [preview, setPreview] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [previewData, setPreviewData] = useState<GenerateResponse | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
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

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setListError("");
      setListLoaded(false);

      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(PAGE_SIZE),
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
  }, [page, filterPeriod, filterStatus, refreshKey]);

  async function handleGenerate(event: React.FormEvent) {
    event.preventDefault();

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
          amount,
          dueDate,
          memberIds: allMembers ? undefined : selectedMemberIds,
          preview,
        },
      });

      setPreviewData(result);
      setNotice(result.message);
      setPage(1);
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

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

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
              required
              className={INPUT_CLASS}
            />
          </label>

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
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-muted-foreground">
            Amounts are stored as integer paise on the server.
          </p>
          <button
            type="submit"
            disabled={generating || (!allMembers && selectedMemberIds.length === 0)}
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
          setPage(1);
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
              setPage(1);
              setRefreshKey((current) => current + 1);
            }}
            className="h-9 rounded-[10px] px-3 text-xs text-muted-foreground transition-colors hover:bg-muted"
          >
            Clear
          </button>
        )}
      </form>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
          <div>
            <h2 className="text-sm font-medium text-foreground">Bills</h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Monthly bills generated for this society.
            </p>
          </div>
          <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
            {total} bills
          </span>
        </div>

        {listError && (
          <div className="border-b border-destructive/20 bg-destructive/[0.06] px-5 py-3">
            <Message tone="error" text={listError} />
          </div>
        )}

        {listLoading ? (
          <TableSkeleton rows={4} />
        ) : listLoaded && bills.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="h-5 w-5" />}
            title="No bills yet"
            description="Generate the first monthly bill using the form above."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                  <th className="px-5 py-3">Bill</th>
                  <th className="px-5 py-3">Period</th>
                  <th className="px-5 py-3">Flat</th>
                  <th className="px-5 py-3">Amount</th>
                  <th className="px-5 py-3">Due</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-[13px]">
                {bills.map((bill) => (
                  <tr
                    key={bill._id}
                    className="transition-colors hover:bg-muted/25"
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-foreground">
                        {bill.billNumber}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {bill.paymentStatus}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {bill.billingPeriod}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {bill.flat || "—"}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-foreground tabular-nums">
                      {formatINRFromPaise(bill.totalPayablePaise)}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      {formatDate(bill.dueDate)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge variant={billVariant(bill.status)} size="sm">
                        {bill.status}
                      </StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > PAGE_SIZE && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-3 text-[11px] text-muted-foreground">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setListLoading(true);
                  setPage((current) => Math.max(1, current - 1));
                }}
                disabled={page <= 1}
                className="rounded-lg border border-border px-3 py-1.5 transition-colors hover:bg-muted disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => {
                  setListLoading(true);
                  setPage((current) => Math.min(totalPages, current + 1));
                }}
                disabled={page >= totalPages}
                className="rounded-lg border border-border px-3 py-1.5 transition-colors hover:bg-muted disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

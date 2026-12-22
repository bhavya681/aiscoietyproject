"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, X } from "lucide-react";

import AppShell from "../components/layout/AppShell";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch, ApiError } from "@/app/lib/api";
import {
  formatCurrency,
  formatDate,
  type MaintenanceRecord,
  type PaymentResponse,
  type PendingResponse,
} from "@/app/lib/types";

const PAYMENT_METHODS = [
  {
    value: "upi",
    label: "UPI or QR code",
    desc: "Google Pay, PhonePe, Paytm",
  },
  {
    value: "bank_transfer",
    label: "NEFT or RTGS",
    desc: "Direct transfer to the society account",
  },
  {
    value: "cash",
    label: "Society office",
    desc: "Pay in person with a manual voucher",
  },
  {
    value: "cheque",
    label: "Cheque or demand draft",
    desc: "Submit a cheque at the society office",
  },
] as const;

type PaymentMethod = (typeof PAYMENT_METHODS)[number]["value"];

type PaymentConfig = {
  upiId: string;
  accountHolderName: string;
  paymentInstructions?: string;
  qrPayload?: string;
};

type PaymentRequestSummary = {
  _id: string;
  amountPaise: number;
  paymentMethod: string;
  status: string;
  createdAt: string;
};

async function fetchPending(): Promise<PendingResponse> {
  return apiFetch<PendingResponse>("/maintenance/pending");
}

async function fetchPaymentConfig(): Promise<PaymentConfig | null> {
  try {
    const data = await apiFetch<{ paymentConfig: PaymentConfig | null }>("/admin/payment-config");
    return data.paymentConfig;
  } catch {
    return null;
  }
}

async function fetchPaymentRequests(): Promise<PaymentRequestSummary[]> {
  try {
    const data = await apiFetch<{ requests: PaymentRequestSummary[] }>("/maintenance/payment-requests");
    return data.requests ?? [];
  } catch {
    return [];
  }
}

export default function MaintenancePage() {
  const [data, setData] = useState<PendingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig | null>(null);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequestSummary[]>([]);

  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [paying, setPaying] = useState(false);
  const [paymentToConfirm, setPaymentToConfirm] = useState<{
    id: string;
    amount: number;
  } | null>(null);
  const [chequeNumber, setChequeNumber] = useState("");
  const [chequeBank, setChequeBank] = useState("");
  const [chequeDate, setChequeDate] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [pending, config, requests] = await Promise.all([fetchPending(), fetchPaymentConfig(), fetchPaymentRequests()]);

        if (cancelled) {
          return;
        }

        setData(pending);
        setPaymentConfig(config);
        setPaymentRequests(requests);
        setError("");
      } catch (caught) {
        if (!cancelled) {
          setError(
            caught instanceof Error
              ? caught.message
              : "Could not load maintenance information."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, []);

  async function confirmPayment() {
    if (!paymentToConfirm) {
      return;
    }

    setPaying(true);
    setError("");
    setNotice("");

    const idempotencyKey =
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(16).slice(2)}`;

    try {
      const result = await apiFetch<PaymentResponse>(
        `/maintenance/pay/${paymentToConfirm.id}`,
        {
          method: "POST",
          headers: { "Idempotency-Key": idempotencyKey },
          body: {
            paymentMethod: method,
            confirmation: true,
            ...(method === "cheque" ? { chequeNumber, bank: chequeBank, chequeDate } : {}),
          },
        }
      );

      setNotice(result.pending
        ? `Payment request for ${formatCurrency(paymentToConfirm.amount)} sent to the society committee. Your bill will change after approval.`
        : `Payment of ${formatCurrency(result.amount ?? paymentToConfirm.amount)} recorded${result.transactionId ? `. Transaction ID: ${result.transactionId}` : ""}.`);

      setData(await fetchPending());
      setPaymentRequests(await fetchPaymentRequests());
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "The payment could not be recorded."
      );
    } finally {
      setPaying(false);
      setPaymentToConfirm(null);
      setChequeNumber("");
      setChequeBank("");
      setChequeDate("");
    }
  }

  const isPending = (data?.totalPending ?? 0) > 0;
  const selectedMethod =
    PAYMENT_METHODS.find((option) => option.value === method) ??
    PAYMENT_METHODS[0];

  return (
    <AppShell>
      <div className="w-full space-y-6 lg:space-y-8">
        <PageHeader
          eyebrow="Billing and payments"
          title="Maintenance"
          description="Review your outstanding dues, record a payment, and keep a clean record of every billing cycle."
          action={
            <Link
              href="/maintenance/history"
              className="inline-flex h-10 items-center justify-center rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              Payment history
            </Link>
          }
        />

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/[0.06] px-4 py-3 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald/20 bg-emerald/[0.07] px-4 py-3 text-sm text-emerald">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        <div className="grid items-start gap-5 xl:grid-cols-12">
          <div className="space-y-5 xl:col-span-7">
            <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    Total outstanding balance
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2.5">
                    <p className="text-[38px] font-semibold leading-none tracking-[-0.04em] text-foreground tabular-nums">
                      {loading ? "" : formatCurrency(data?.totalPending ?? 0)}
                    </p>
                    <StatusBadge variant={isPending ? "warning" : "success"} size="sm">
                      {isPending ? "Dues active" : "All clear"}
                    </StatusBadge>
                  </div>
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    {isPending
                      ? "Settle your balance before the due date to avoid late fees."
                      : "There are no outstanding maintenance charges."}
                  </p>
                </div>

                <div className="rounded-xl bg-muted/55 px-4 py-3 text-right">
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Standard monthly
                  </p>
                  <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">
                    {formatCurrency(data?.monthlyAmount ?? 0)}
                  </p>
                </div>
              </div>

              <div className="my-5 h-px bg-border/70" />

              <dl className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border/70 px-3.5 py-3">
                  <dt className="text-[11px] text-muted-foreground">
                    Next due date
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-foreground">
                    {data?.nextDueDate
                      ? formatDate(data.nextDueDate)
                      : "No pending due date"}
                  </dd>
                </div>

                <div className="rounded-xl border border-border/70 px-3.5 py-3">
                  <dt className="text-[11px] text-muted-foreground">
                    Account standing
                  </dt>
                  <dd className="mt-0.5 text-[13px] font-medium text-foreground">
                    {isPending ? "Payment required" : "In good standing"}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
              <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
                <div>
                  <h2 className="text-sm font-medium text-foreground">
                    Pending invoices
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Select a billing cycle to record payment.
                  </p>
                </div>
                <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
                  {data?.maintenance?.length ?? 0} pending
                </span>
              </div>

              {!loading && !data?.maintenance?.length ? (
                <div className="px-5 py-12 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-emerald" />
                  <p className="mt-3 text-sm font-medium text-foreground">
                    You are all caught up
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    No pending maintenance charges for your flats.
                  </p>
                </div>
              ) : (
                <>
                  {groupByFlat(data?.maintenance ?? []).map((group) => (
                    <section
                      key={group.flatKey}
                      className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card"
                    >
                      <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
                        <div>
                          <h2 className="text-sm font-medium text-foreground">
                            {group.label}
                          </h2>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Outstanding{" "}
                            <span className="font-semibold text-foreground">
                              {formatCurrency(group.totalPending)}
                            </span>
                          </p>
                        </div>
                        <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
                          {group.records.length} due
                        </span>
                      </div>
                      <div className="divide-y divide-border/60">
                        {group.records.map((record) => (
                          <div
                            key={record._id}
                            className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-[13px] font-medium text-foreground">
                                  Maintenance fee
                                </p>
                                <StatusBadge variant="warning" size="sm">
                                  Due
                                </StatusBadge>
                              </div>
                              <p className="mt-1 text-[11px] text-muted-foreground">
                                {formatDate(record.dueDate)} · Base{" "}
                                {formatCurrency(record.monthlyAmount)} ·
                                Outstanding {formatCurrency(
                                  record.pendingAmount
                                )}
                              </p>
                            </div>

                            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5">
                              <Link
                                href={`/maintenance/invoice/${record._id}`}
                                className="inline-flex h-9 items-center justify-center rounded-[9px] border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                              >
                                View invoice
                              </Link>

                              <button
                                type="button"
                                onClick={() =>
                                  setPaymentToConfirm({
                                    id: record._id,
                                    amount: record.pendingAmount,
                                  })
                                }
                                disabled={paying}
                                className="inline-flex h-9 items-center justify-center rounded-[9px] bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
                              >
                                Pay {formatCurrency(record.pendingAmount)}
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}
                </>
              )}
            </section>

            {paymentRequests.length > 0 && <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6"><h2 className="text-sm font-medium text-foreground">Payment requests</h2><p className="mt-0.5 text-xs text-muted-foreground">Your bill changes only after a committee reviewer approves the request.</p><div className="mt-4 space-y-2">{paymentRequests.map((request) => <div key={request._id} className="flex items-center justify-between gap-3 rounded-xl border border-border/70 px-3 py-2.5"><div><p className="text-xs font-medium capitalize text-foreground">{request.paymentMethod.replace("_", " ")}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{new Date(request.createdAt).toLocaleDateString("en-IN")}</p></div><div className="text-right"><p className="text-xs font-semibold text-foreground">{formatCurrency(request.amountPaise / 100)}</p><StatusBadge variant={request.status === "approved" ? "success" : request.status === "rejected" ? "danger" : "warning"} size="sm">{request.status}</StatusBadge></div></div>)}</div></section>}
          </div>

          <div className="space-y-5 xl:col-span-5">
            <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
              <h2 className="text-sm font-medium text-foreground">
                Payment method
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Choose how you want this payment recorded.
              </p>

              <div className="mt-4 space-y-2">
                {PAYMENT_METHODS.map((option) => {
                  const active = method === option.value;

                  return (
                    <label
                      key={option.value}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors ${
                        active
                          ? "border-primary/30 bg-accent"
                          : "border-border/70 hover:bg-muted/50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        value={option.value}
                        checked={active}
                        onChange={() => setMethod(option.value)}
                        className="sr-only"
                      />

                      <span
                        className={`mt-1.5 h-3.5 w-3.5 shrink-0 rounded-full border ${
                          active
                            ? "border-primary bg-primary ring-2 ring-primary/15 ring-inset"
                            : "border-input"
                        }`}
                      />

                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium text-foreground">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                          {option.desc}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="mt-4 space-y-1.5 border-t border-border/70 pt-4">
                {[
                  "Instant invoice generation",
                  "Bank-audited reconciliation",
                  "Treasurer notification",
                ].map((item) => (
                  <p
                    key={item}
                    className="flex items-center gap-2 text-[11px] text-muted-foreground"
                  >
                    <span className="h-1 w-1 rounded-full bg-muted-foreground/60" />
                    {item}
                  </p>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-border/80 bg-muted/35 p-5">
              <h2 className="text-xs font-medium text-foreground">
                Direct transfer details
              </h2>

              <p className="mt-3 text-[13px] font-medium text-foreground">
                {paymentConfig ? "Approved society payment account" : "UPI account pending approval"}
              </p>

              <div className="mt-2 divide-y divide-border/70 text-[11px]">
                <DetailRow label="UPI ID" value={paymentConfig?.upiId ?? "Not available yet"} />
                <DetailRow label="Account holder" value={paymentConfig?.accountHolderName ?? "Main admin approval required"} />
                {paymentConfig?.paymentInstructions ? <DetailRow label="Instructions" value={paymentConfig.paymentInstructions} /> : null}
              </div>
            </section>
          </div>
        </div>
      </div>

      {paymentToConfirm && (
        <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
          <div
            className="absolute inset-0 bg-foreground/30 backdrop-blur-[2px]"
            onClick={() => !paying && setPaymentToConfirm(null)}
            aria-hidden
          />

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-dialog-title"
            className="relative w-full max-w-md rounded-2xl border border-border/80 bg-card p-5 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setPaymentToConfirm(null)}
              disabled={paying}
              aria-label="Close"
              className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>

            <h2
              id="payment-dialog-title"
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              Confirm payment
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              This records the payment immediately and generates an official
              receipt for your account.
            </p>

            <dl className="mt-4 space-y-2 rounded-xl bg-muted/55 p-3.5 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="font-semibold text-foreground tabular-nums">
                  {formatCurrency(paymentToConfirm.amount)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Method</dt>
                <dd className="font-medium text-foreground">
                  {selectedMethod.label}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Society</dt>
                <dd className="text-right font-medium text-foreground">
                  Palm Grove Residency
                </dd>
              </div>
            </dl>

            {method === "cheque" && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-muted-foreground">Cheque number<input value={chequeNumber} onChange={(event) => setChequeNumber(event.target.value)} required className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs text-foreground" /></label>
                <label className="text-xs text-muted-foreground">Bank<input value={chequeBank} onChange={(event) => setChequeBank(event.target.value)} required className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs text-foreground" /></label>
                <label className="text-xs text-muted-foreground sm:col-span-2">Cheque date<input type="date" value={chequeDate} onChange={(event) => setChequeDate(event.target.value)} required className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs text-foreground" /></label>
              </div>
            )}

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                onClick={() => setPaymentToConfirm(null)}
                disabled={paying}
                className="flex h-10 flex-1 items-center justify-center rounded-[10px] border border-border bg-card text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmPayment}
                disabled={paying}
                className="flex h-10 flex-[1.4] items-center justify-center rounded-[10px] bg-primary text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                {paying ? "Submitting..." : method === "upi" ? "Submit payment request" : "Request approval"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium text-foreground">{value}</span>
    </div>
  );
}

type FlatGroup = {
  flatKey: string;
  label: string;
  totalPending: number;
  records: MaintenanceRecord[];
};

function groupByFlat(records: MaintenanceRecord[]): FlatGroup[] {
  const map = new Map<string, FlatGroup>();

  for (const record of records) {
    const flatKey =
      record.flatId || record.flatNumber || "unassigned";
    const label =
      [record.buildingName, record.wingName, record.flatNumber]
        .filter(Boolean)
        .join(" · ") || (record.flatNumber || "Flat");
    let group = map.get(flatKey);
    if (!group) {
      group = { flatKey, label, totalPending: 0, records: [] };
      map.set(flatKey, group);
    }
    group.records.push(record);
    group.totalPending += record.pendingAmount;
  }

  return Array.from(map.values()).map((group) => ({
    ...group,
    records: group.records.sort(
      (a, b) =>
        new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime()
    ),
  }));
}

import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, CreditCard, Download, Shield, X, CheckCircle2 } from "lucide-react";
import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatINRFromPaise } from "@/app/lib/money";
import { formatDateTime } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { apiFetch } from "@/app/lib/api";

interface PaymentDetail {
  _id: string;
  society: { _id: string; name: string; slug: string } | null;
  user: { _id: string; name: string; email: string } | null;
  flat: string;
  amount: string;
  amountPaise: number;
  paymentMethod: string;
  verificationStatus: string;
  verifiedBy: string | null;
  verifiedAt: string | null;
  transactionId: string;
  billNumber: string;
  status: string;
  reversed: boolean;
  reversedAt: string | null;
  reversalReason: string;
  reversalReference: string;
  createdAt: string;
  paymentDate: string;
}

async function getPaymentDetail(id: string): Promise<PaymentDetail | null> {
  try {
    const data = await apiFetch<{ payment: PaymentDetail }>(`/api/platform/payments/${id}`);
    return data.payment;
  } catch {
    return null;
  }
}

async function verifyPayment(id: string, verificationStatus: "verified" | "rejected", reason?: string) {
  return apiFetch(`/api/platform/payments/${id}/verify`, {
    method: "PATCH",
    body: { verificationStatus, reason },
  });
}

export default async function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePlatformAdminOrRedirect();

  const { id } = await params;
  const payment = await getPaymentDetail(id);

  if (!payment) {
    notFound();
  }

  const statusVariant = (status: string) => {
    if (status === "success") return "success" as const;
    if (status === "failed") return "danger" as const;
    if (status === "reversed") return "warning" as const;
    return "info" as const;
  };

  const verificationVariant = (status: string) => {
    if (status === "verified") return "success" as const;
    if (status === "rejected") return "danger" as const;
    return "warning" as const;
  };

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="Global financial oversight"
        title="Payment details"
        description={payment.transactionId}
        action={
          <Link
            href="/main-admin/payments"
            className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Back to payments
          </Link>
        }
      />

      <div className="grid gap-5 lg:grid-cols-4">
        <div className="lg:col-span-3 space-y-5">
          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Payment ID</p>
                <p className="mt-1 font-mono text-sm text-foreground">{payment._id}</p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge variant={verificationVariant(payment.verificationStatus)} size="sm">
                  {payment.verificationStatus}
                </StatusBadge>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                <p className="text-[11px] text-muted-foreground">Amount</p>
                <p className="mt-1 text-lg font-semibold text-foreground tabular-nums">{payment.amount}</p>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                <p className="text-[11px] text-muted-foreground">Method</p>
                <p className="mt-1 text-sm font-medium text-foreground capitalize">{payment.paymentMethod.replace("_", " ")}</p>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                <p className="text-[11px] text-muted-foreground">Transaction ID</p>
                <p className="mt-1 font-mono text-[12px] text-foreground">{payment.transactionId}</p>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                <p className="text-[11px] text-muted-foreground">Bill</p>
                <p className="mt-1 font-mono text-[12px] text-foreground">{payment.billNumber}</p>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                <p className="text-[11px] text-muted-foreground">Status</p>
                <p className="mt-1">
                  <StatusBadge variant={statusVariant(payment.status)} size="sm">
                    {payment.status}
                  </StatusBadge>
                </p>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                <p className="text-[11px] text-muted-foreground">Created</p>
                <p className="mt-1 text-sm text-foreground">{formatDateTime(payment.createdAt)}</p>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                <p className="text-[11px] text-muted-foreground">Payment Date</p>
                <p className="mt-1 text-sm text-foreground">{formatDateTime(payment.paymentDate)}</p>
              </div>
              {payment.verifiedAt && (
                <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                  <p className="text-[11px] text-muted-foreground">Verified</p>
                  <p className="mt-1 text-sm text-foreground">{formatDateTime(payment.verifiedAt)}</p>
                </div>
              )}
              {payment.verifiedBy && (
                <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
                  <p className="text-[11px] text-muted-foreground">Verified By</p>
                  <p className="mt-1 font-mono text-[12px] text-foreground">{payment.verifiedBy}</p>
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
            <div className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" />
              <h2 className="text-sm font-medium text-foreground">Resident</h2>
            </div>
            <div className="mt-4 flex items-center gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary text-[13px] font-semibold text-primary-foreground">
                {payment.user?.name?.charAt(0)?.toUpperCase() ?? "U"}
              </div>
              <div className="min-w-0">
                <p className="font-medium text-foreground">{payment.user?.name ?? "Unknown"}</p>
                <p className="text-sm text-muted-foreground">{payment.user?.email ?? "—"}</p>
                <p className="text-xs text-muted-foreground">Flat: {payment.flat ?? "—"}</p>
              </div>
            </div>
            {payment.society && (
              <div className="mt-4 flex items-center gap-2">
                <Link
                  href={`/main-admin/societies/${payment.society._id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                >
                  <Shield className="h-3.5 w-3.5" />
                  {payment.society.name} ({payment.society.slug})
                </Link>
              </div>
            )}
          </section>

          {payment.reversed && (
            <section className="rounded-2xl border border-destructive/20 bg-destructive/[0.04] p-5 shadow-card">
              <div className="flex items-center gap-2">
                <X className="h-4 w-4 text-destructive" />
                <h2 className="text-sm font-medium text-destructive">Reversal Details</h2>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] text-muted-foreground">Reason</p>
                  <p className="mt-1 text-sm text-foreground">{payment.reversalReason || "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Reference</p>
                  <p className="mt-1 font-mono text-[12px] text-foreground">{payment.reversalReference || "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] text-muted-foreground">Reversed At</p>
                  <p className="mt-1 text-sm text-foreground">{formatDateTime(payment.reversedAt)}</p>
                </div>
              </div>
            </section>
          )}
        </div>

        <div className="space-y-5">
          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
            <h2 className="text-sm font-medium text-foreground">Verification</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Verify or reject this payment after confirming with bank records.
            </p>

            <div className="mt-5 space-y-3">
              {payment.verificationStatus === "unverified" ? (
                <>
                  <button
                    type="button"
                    onClick={() => verifyPayment(id, "verified")}
                    className="inline-flex w-full h-10 items-center justify-center gap-2 rounded-[10px] bg-emerald-500 px-4 text-xs font-medium text-white transition-colors hover:bg-emerald-600"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark as Verified
                  </button>
                  <button
                    type="button"
                    onClick={() => verifyPayment(id, "rejected")}
                    className="inline-flex w-full h-10 items-center justify-center gap-2 rounded-[10px] border border-destructive bg-destructive/5 px-4 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10"
                  >
                    <X className="h-3.5 w-3.5" />
                    Mark as Rejected
                  </button>
                </>
              ) : (
                <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 text-center">
                  <p className="text-sm font-medium text-foreground">
                    Payment is {payment.verificationStatus}
                  </p>
                  {payment.verifiedAt && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      On {formatDateTime(payment.verifiedAt)}
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-card sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Amount (paise)</p>
                <p className="mt-1 font-mono text-lg font-semibold text-foreground tabular-nums">{payment.amountPaise}</p>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-border/70">
              <p className="text-xs font-medium text-muted-foreground">Payment ID</p>
              <p className="mt-1 font-mono text-[11px] text-foreground">{payment._id}</p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
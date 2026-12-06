"use client";

import { useEffect, useState } from "react";
import { History } from "lucide-react";

import { apiFetch } from "@/app/lib/api";
import { formatDateTime } from "@/app/lib/types";
import EmptyState from "@/app/components/ui/EmptyState";
import { TableSkeleton } from "@/app/components/ui/LoadingSkeleton";

const INPUT_CLASS =
  "h-9 w-full rounded-[10px] border border-input bg-card px-3 text-xs text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10";
const PAGE_SIZE = 10;

type AuditLog = {
  _id: string;
  actorId: string;
  actorName?: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  reason: string;
  requestId: string;
  before?: unknown;
  after?: unknown;
  createdAt: string | null;
};

type AuditLogResponse = {
  success: boolean;
  logs: AuditLog[];
  total: number;
  page: number;
  limit: number;
  message: string;
};

function shortId(value: string) {
  if (!value) return "—";
  return value.length > 12 ? `${value.slice(0, 8)}…${value.slice(-4)}` : value;
}

function actionLabel(action: string) {
  return action.replace(/[._-]+/g, " ").replace(/([a-z])/g, (m) => m.toUpperCase());
}

function summarize(log: AuditLog) {
  const after = (log.after && typeof log.after === "object") ? (log.after as Record<string, unknown>) : null;
  if (log.action === "bill.generated" && after) {
    const count = after.count ?? "?";
    const period = after.billingPeriod ?? log.entityId;
    const amt = typeof after.totalAmountPaise === "number" ? ` · ₹${(after.totalAmountPaise/100).toLocaleString("en-IN")}` : "";
    return `${count} bill(s) for ${period}${amt}`;
  }
  if (log.action === "bill.modified" && after) {
    const parts: string[] = [];
    if (after.status) parts.push(`status: ${String(after.status)}`);
    if (typeof after.principalPaise === "number") parts.push(`amount: ₹${(after.principalPaise/100).toLocaleString("en-IN")}`);
    if (after.dueDate) parts.push(`due: ${String(after.dueDate).slice(0,10)}`);
    if (after.reason) parts.push(`reason: ${String(after.reason)}`);
    return parts.length ? parts.join(" · ") : "Bill details updated";
  }
  if (log.reason) return log.reason;
  return "—";
}

export default function AuditLogPanel({
  refreshToken = 0,
}: {
  refreshToken?: number;
}) {
  const [actionDraft, setActionDraft] = useState("");
  const [entityDraft, setEntityDraft] = useState("");
  const [action, setAction] = useState("");
  const [entityType, setEntityType] = useState("");
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });

      if (action) {
        params.set("action", action);
      }

      if (entityType) {
        params.set("entityType", entityType);
      }

      setError("");
      setLoaded(false);

      try {
        const data = await apiFetch<AuditLogResponse>(`/audit-logs?${params}`);

        if (cancelled) {
          return;
        }

        setLogs(data.logs);
        setTotal(data.total);
        setLoaded(true);
      } catch (caught) {
        if (!cancelled) {
          setLogs([]);
          setError(
            caught instanceof Error
              ? caught.message
              : "Could not load audit logs."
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
  }, [action, entityType, page, refreshKey, refreshToken]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section className="space-y-4">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setLoading(true);
          setAction(actionDraft.trim());
          setEntityType(entityDraft.trim());
          setPage(1);
          setRefreshKey((current) => current + 1);
        }}
        className="flex flex-wrap items-end gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-card"
      >
        <label className="min-w-[180px] flex-1">
          <span className="mb-1.5 block text-[11px] font-medium text-muted-foreground">
            Action
          </span>
          <input
            value={actionDraft}
            onChange={(event) => setActionDraft(event.target.value)}
            placeholder="bill.generated"
            className={INPUT_CLASS}
          />
        </label>
        <label className="min-w-[180px] flex-1">
          <span className="mb-1.5 block text-[11px] font-medium text-muted-foreground">
            Entity type
          </span>
          <input
            value={entityDraft}
            onChange={(event) => setEntityDraft(event.target.value)}
            placeholder="Bill"
            className={INPUT_CLASS}
          />
        </label>
        <button
          type="submit"
          className="h-9 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          Apply filters
        </button>
        {(action || entityType) && (
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setAction("");
              setEntityType("");
              setActionDraft("");
              setEntityDraft("");
              setPage(1);
              setRefreshKey((current) => current + 1);
            }}
            className="h-9 rounded-[10px] px-3 text-xs text-muted-foreground transition-colors hover:bg-muted"
          >
            Clear
          </button>
        )}
      </form>

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary" />
            <div>
              <h2 className="text-sm font-medium text-foreground">
                Audit history
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Server-recorded billing and payment actions.
              </p>
            </div>
          </div>
          <span className="rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
            {total} events
          </span>
        </div>

        {error && (
          <p
            role="alert"
            className="border-b border-destructive/20 bg-destructive/[0.06] px-5 py-3 text-xs text-destructive"
          >
            {error}
          </p>
        )}

        {loading ? (
          <TableSkeleton rows={4} />
        ) : loaded && logs.length === 0 ? (
          <EmptyState
            icon={<History className="h-5 w-5" />}
            title="No audit events"
            description="Billing and payment actions will appear here as they happen."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left">
              <thead>
                <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
                  <th className="px-5 py-3">Time</th>
                  <th className="px-5 py-3">Action</th>
                  <th className="px-5 py-3">Details</th>
                  <th className="px-5 py-3">Actor</th>
                  <th className="px-5 py-3">Reference</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60 text-[12px]">
                {logs.map((log) => (
                  <tr key={log._id} className="align-top transition-colors hover:bg-muted/25">
                    <td className="px-5 py-3.5 whitespace-nowrap text-muted-foreground">
                      {formatDateTime(log.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex rounded-md bg-muted px-2 py-1 text-[10px] font-medium text-foreground">
                        {actionLabel(log.action)}
                      </span>
                      <p className="mt-1 text-[10px] text-muted-foreground">{log.action}</p>
                    </td>
                    <td className="px-5 py-3.5 text-foreground">
                      <p className="text-[12px]">{summarize(log)}</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        {log.entityType}{log.entityId ? ` · ${log.entityId}` : ""}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      <p className="text-[12px] text-foreground">{log.actorName || "System / Unknown"}</p>
                      <p className="text-[10px]">{log.actorEmail || shortId(log.actorId)}</p>
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground">
                      <p className="text-[10px]">Req: {log.requestId ? shortId(log.requestId) : "—"}</p>
                      <p className="text-[10px]">Actor ID: {shortId(log.actorId)}</p>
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
                  setLoading(true);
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
                  setLoading(true);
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
      </div>
    </section>
  );
}

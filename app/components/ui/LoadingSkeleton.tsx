import { cn } from "@/app/lib/utils";

export interface LoadingSkeletonProps {
  className?: string;
  count?: number;
}

export default function LoadingSkeleton({
  className,
  count = 1,
}: LoadingSkeletonProps) {
  return (
    <div className={cn("space-y-3", className)} aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="skeleton-shimmer h-4 w-full rounded-md bg-muted"
        />
      ))}
    </div>
  );
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card" aria-hidden="true">
      <div className="flex items-start justify-between">
        <div className="space-y-2">
          <div className="skeleton-shimmer h-3 w-24 rounded bg-muted" />
          <div className="skeleton-shimmer h-7 w-20 rounded bg-muted" />
        </div>
        <div className="skeleton-shimmer h-9 w-9 rounded-[10px] bg-muted" />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-card" aria-hidden="true">
      <div className="skeleton-shimmer h-4 w-32 rounded bg-muted" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="skeleton-shimmer h-10 rounded bg-muted" />
        ))}
      </div>
    </div>
  );
}

export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-6" aria-label="Loading page">
      <div className="space-y-3">
        <div className="skeleton-shimmer h-3 w-28 rounded bg-muted" />
        <div className="skeleton-shimmer h-9 w-64 max-w-full rounded-lg bg-muted" />
        <div className="skeleton-shimmer h-4 w-[min(100%,520px)] rounded bg-muted" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => <StatCardSkeleton key={index} />)}
      </div>
      <TableSkeleton rows={rows} />
    </div>
  );
}

import { cn } from "@/app/lib/utils";

export interface LoadingSkeletonProps {
  className?: string;
  count?: number;
}

export function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div className={cn("skeleton-shimmer rounded bg-muted", className)} />;
}

export default function LoadingSkeleton({
  className,
  count = 1,
}: LoadingSkeletonProps) {
  return (
    <div className={cn("space-y-3", className)} aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <SkeletonBlock key={index} className="h-4 w-full rounded-md" />
      ))}
    </div>
  );
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card" aria-hidden="true">
      <div className="flex items-start justify-between">
        <div className="space-y-2">
          <SkeletonBlock className="h-3 w-24" />
          <SkeletonBlock className="h-7 w-20" />
        </div>
        <SkeletonBlock className="h-9 w-9 rounded-[10px]" />
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-card" aria-hidden="true">
      <SkeletonBlock className="h-4 w-32" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: rows }).map((_, index) => (
          <SkeletonBlock key={index} className="h-10 rounded" />
        ))}
      </div>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card" aria-hidden="true">
      <SkeletonBlock className="h-4 w-32" />
      <SkeletonBlock className="mt-3 h-8 w-3/4" />
      <SkeletonBlock className="mt-3 h-3 w-full" />
      <SkeletonBlock className="mt-2 h-3 w-2/3" />
    </div>
  );
}

export function ChartSkeleton() {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card" aria-hidden="true">
      <div className="flex items-center justify-between gap-3"><SkeletonBlock className="h-4 w-36" /><SkeletonBlock className="h-8 w-20" /></div>
      <SkeletonBlock className="mt-5 h-48 w-full rounded-xl" />
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card" aria-hidden="true">
      <div className="flex items-center gap-3"><SkeletonBlock className="h-12 w-12 rounded-full" /><div className="min-w-0 flex-1"><SkeletonBlock className="h-4 w-32" /><SkeletonBlock className="mt-2 h-3 w-48 max-w-full" /></div></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2"><SkeletonBlock className="h-10" /><SkeletonBlock className="h-10" /></div>
    </div>
  );
}

export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-card" aria-hidden="true">
      <SkeletonBlock className="h-4 w-40" />
      <div className="mt-5 grid gap-4 sm:grid-cols-2">{Array.from({ length: fields }).map((_, index) => <div key={index}><SkeletonBlock className="mb-2 h-3 w-24" /><SkeletonBlock className="h-10" /></div>)}</div>
      <SkeletonBlock className="mt-5 h-10 w-28" />
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return <div className="space-y-2" aria-hidden="true">{Array.from({ length: rows }).map((_, index) => <div key={index} className="flex items-center gap-3 rounded-xl border border-border/70 bg-card p-3"><SkeletonBlock className="h-9 w-9 rounded-full" /><div className="min-w-0 flex-1"><SkeletonBlock className="h-3 w-1/2" /><SkeletonBlock className="mt-2 h-3 w-1/3" /></div><SkeletonBlock className="h-6 w-16 rounded-full" /></div>)}</div>;
}

export function ModalSkeleton() {
  return <div className="w-full max-w-lg rounded-2xl border border-border/80 bg-card p-5 shadow-xl" aria-hidden="true"><div className="flex items-center justify-between"><SkeletonBlock className="h-4 w-32" /><SkeletonBlock className="h-8 w-8 rounded-lg" /></div><FormSkeleton fields={3} /></div>;
}

export function DashboardSkeleton() {
  return <div className="space-y-5" aria-label="Loading dashboard" aria-busy="true"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, index) => <StatCardSkeleton key={index} />)}</div><div className="grid gap-5 xl:grid-cols-2"><ChartSkeleton /><ChartSkeleton /></div><TableSkeleton rows={4} /></div>;
}

export function PageSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-6" aria-label="Loading page">
      <div className="space-y-3" aria-hidden="true">
        <SkeletonBlock className="h-3 w-28" />
        <SkeletonBlock className="h-8 w-64 max-w-full rounded-lg" />
        <SkeletonBlock className="h-4 w-[min(100%,520px)]" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => <StatCardSkeleton key={index} />)}
      </div>
      <TableSkeleton rows={rows} />
    </div>
  );
}

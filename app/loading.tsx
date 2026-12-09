import { Logo } from "@/app/components/ui/Logo";
import { PageSkeleton } from "@/app/components/ui/LoadingSkeleton";

export default function Loading() {
  return (
    <div className="min-h-dvh bg-background px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
      <div className="mx-auto flex w-full max-w-[1480px] items-center gap-2 border-b border-border/60 pb-5">
        <Logo size="md" showText />
        <span className="ml-auto h-8 w-24 skeleton-shimmer rounded-lg bg-muted" />
      </div>
      <div className="mx-auto mt-8 max-w-[1480px]"><PageSkeleton /></div>
    </div>
  );
}

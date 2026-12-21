import { PageSkeleton } from "@/app/components/ui/LoadingSkeleton";

export default function Loading() {
  return (
    <main className="min-h-screen bg-background px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
      <PageSkeleton rows={5} />
    </main>
  );
}

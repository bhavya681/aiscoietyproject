"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/app/components/ui/Logo";

export default function GlobalLoadingIndicator() {
  const [pending, setPending] = useState(0);

  useEffect(() => {
    function handleRequest(event: Event) {
      const state = (event as CustomEvent<{ state?: string }>).detail?.state;
      setPending((current) => state === "start" ? current + 1 : Math.max(0, current - 1));
    }

    window.addEventListener("societyai:request", handleRequest);
    return () => window.removeEventListener("societyai:request", handleRequest);
  }, []);

  if (pending === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[100]" role="status" aria-live="polite" aria-label="Working">
      <div className="h-0.5 w-full overflow-hidden bg-primary/15">
        <div className="h-full w-1/3 animate-loading-bar rounded-full bg-primary" />
      </div>
      <div className="absolute right-3 top-3 hidden items-center gap-2 rounded-full border border-border/70 bg-card/95 px-3 py-1.5 text-[11px] font-medium text-foreground shadow-lg backdrop-blur sm:flex">
        <Logo size="sm" />
        <span>Saving changes…</span>
      </div>
    </div>
  );
}

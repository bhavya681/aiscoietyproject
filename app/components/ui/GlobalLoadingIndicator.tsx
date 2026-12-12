"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

type RequestDetail = {
  state?: string;
  method?: string;
};

export default function GlobalLoadingIndicator() {
  const [pending, setPending] = useState({ total: 0, mutations: 0 });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    function handleRequest(event: Event) {
      const detail = (event as CustomEvent<RequestDetail>).detail;
      const isMutation = detail?.method !== "GET";

      setPending((current) => {
        if (detail?.state === "start") {
          return {
            total: current.total + 1,
            mutations: current.mutations + (isMutation ? 1 : 0),
          };
        }

        return {
          total: Math.max(0, current.total - 1),
          mutations: Math.max(0, current.mutations - (isMutation ? 1 : 0)),
        };
      });
    }

    window.addEventListener("societyai:request", handleRequest);
    return () => window.removeEventListener("societyai:request", handleRequest);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setVisible(pending.total > 0),
      pending.total > 0 ? 220 : 0,
    );

    return () => window.clearTimeout(timer);
  }, [pending.total]);

  if (!visible) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-[100] max-w-[calc(100vw-2rem)] sm:right-6"
      role="status"
      aria-live="polite"
      aria-label={pending.mutations > 0 ? "Saving changes" : "Loading"}
    >
      <div className="flex items-center gap-2 rounded-xl border border-border/80 bg-card/95 px-3 py-2 text-xs font-medium text-foreground shadow-lg backdrop-blur-xl">
        <LoaderCircle className="h-3.5 w-3.5 shrink-0 animate-spin text-primary" />
        <span>{pending.mutations > 0 ? "Saving changes..." : "Loading..."}</span>
      </div>
    </div>
  );
}

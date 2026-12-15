"use client";

import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/app/lib/utils";

export type ViewMode = "table" | "card";

export function ViewToggle({
  value,
  onChange,
  className,
}: {
  value: ViewMode;
  onChange: (v: ViewMode) => void;
  className?: string;
}) {
  return (
    <div className={cn("inline-flex rounded-lg border border-border bg-muted/40 p-0.5", className)}>
      <button
        type="button"
        onClick={() => onChange("table")}
        className={cn(
          "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
          value === "table" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
        )}
        aria-pressed={value === "table"}
      >
        <List className="h-3.5 w-3.5" /> Table
      </button>
      <button
        type="button"
        onClick={() => onChange("card")}
        className={cn(
          "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors",
          value === "card" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
        )}
        aria-pressed={value === "card"}
      >
        <LayoutGrid className="h-3.5 w-3.5" /> Cards
      </button>
    </div>
  );
}

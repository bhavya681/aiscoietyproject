"use client";

import { FileText } from "lucide-react";

export default function AuditCopyActions({
  before,
  after,
}: {
  before: unknown;
  after: unknown;
}) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(JSON.stringify(before, null, 2))}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        title="Copy before state"
        aria-label="Copy before state"
      >
        <FileText className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(JSON.stringify(after, null, 2))}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        title="Copy after state"
        aria-label="Copy after state"
      >
        <FileText className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

import type { ReactNode } from "react";
import { cn } from "@/app/lib/utils";

export interface PageHeaderProps {
  title: string;
  description?: string;
  breadcrumb?: ReactNode;
  action?: ReactNode;
  eyebrow?: string;
  className?: string;
}

export default function PageHeader({
  title,
  description,
  breadcrumb,
  action,
  eyebrow,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn("space-y-3", className)}>
      {breadcrumb && (
        <div className="truncate text-[11px] text-muted-foreground">{breadcrumb}</div>
      )}

      <div className="flex min-w-0 flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0">
          {eyebrow && (
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-primary">{eyebrow}</p>
          )}
          <h1 className="break-words text-[22px] font-semibold leading-tight tracking-[-0.025em] text-foreground sm:text-[26px]">
            {title}
          </h1>
          {description && (
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
              {description}
            </p>
          )}
        </div>

        {action && (
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:max-w-[48%] sm:justify-end">
            {action}
          </div>
        )}
      </div>
    </div>
  );
}

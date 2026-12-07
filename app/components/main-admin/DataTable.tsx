import { cn } from "@/app/lib/utils";

interface Column<T> {
  key: string;
  header: string;
  mobileLabel?: string;
  render?: (row: T, index: number) => React.ReactNode;
  className?: string;
  hidden?: boolean;
  breakpoint?: "md" | "lg" | "xl";
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  emptyMessage?: string;
  emptyIcon?: React.ReactNode;
  rowClassName?: string | ((row: T, index: number) => string);
  className?: string;
}

export default function DataTable<T>({
  columns,
  data,
  keyExtractor,
  emptyMessage = "No data available",
  emptyIcon,
  rowClassName,
  className,
}: DataTableProps<T>) {
  const visibleColumns = columns.filter((c) => !c.hidden);

  if (!data.length) {
    return (
      <div className="px-5 py-12 text-center">
        {emptyIcon && <div className="mx-auto h-8 w-8 text-muted-foreground/60">{emptyIcon}</div>}
        <p className="mt-3 text-sm font-medium text-foreground">{emptyMessage}</p>
      </div>
    );
  }

  const mobileColumns = visibleColumns.filter((c) => c.mobileLabel);

  return (
    <div className={cn("overflow-x-auto", className)}>
      {/* Desktop/table table view */}
      <table className="w-full text-left sm:table">
        <caption className="sr-only">Data table</caption>
        <thead>
          <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground sm:table-row">
            {visibleColumns.map((col) => (
              <th key={col.key} className={cn("px-5 py-3 sm:table-cell", col.className)}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60 text-[13px] sm:table-group">
          {data.map((row, index) => (
            <tr
              key={keyExtractor(row)}
              className={cn(
                "transition-colors hover:bg-muted/25 sm:table-row",
                typeof rowClassName === "function" ? rowClassName(row, index) : rowClassName
              )}
            >
              {visibleColumns.map((col) => (
                <td key={col.key} className={cn("px-5 py-3.5 sm:table-cell", col.className)}>
                  {col.render ? col.render(row, index) : String((row as Record<string, unknown>)[col.key] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Mobile stacked card view */}
      {mobileColumns.length > 0 && (
        <div className="sm:hidden space-y-3">
          {data.map((row, index) => (
            <div
              key={keyExtractor(row)}
              className="rounded-2xl border border-border/80 bg-card p-4 shadow-sm"
            >
              {mobileColumns.map((col) => {
                const value = col.render ? col.render(row, index) : String((row as Record<string, unknown>)[col.key] ?? "");
                return (
                  <div key={col.key} className="flex items-start gap-2 pb-2 border-b border-border/50 last:border-b-0 last:pb-0">
                    <span className="shrink-0 text-[11px] font-medium text-muted-foreground w-20 leading-none">
                      {col.mobileLabel}
                    </span>
                    <div className="flex-1 min-w-0 text-[13px] text-foreground break-words">{value}</div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

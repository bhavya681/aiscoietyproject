import { cn } from "@/app/lib/utils";

interface Column<T> {
  key: string;
  header: string;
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
  if (!data.length) {
    return (
      <div className="px-5 py-12 text-center">
        {emptyIcon && <div className="mx-auto h-8 w-8 text-muted-foreground/60">{emptyIcon}</div>}
        <p className="mt-3 text-sm font-medium text-foreground">{emptyMessage}</p>
      </div>
    );
  }

  const visibleColumns = columns.filter(c => !c.hidden);

  return (
    <div className={cn("overflow-x-auto", className)}>
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-medium text-muted-foreground">
            {visibleColumns.map((col) => (
              <th key={col.key} className={cn("px-5 py-3", col.className)}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60 text-[13px]">
          {data.map((row, index) => (
            <tr
              key={keyExtractor(row)}
              className={cn("transition-colors hover:bg-muted/25", typeof rowClassName === "function" ? rowClassName(row, index) : rowClassName)}
            >
              {visibleColumns.map((col) => (
                <td key={col.key} className={cn("px-5 py-3.5", col.className)}>
                  {col.render ? col.render(row, index) : String((row as Record<string, unknown>)[col.key] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
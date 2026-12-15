import { cn } from "@/app/lib/utils";
import { Search, Filter, ChevronDown } from "lucide-react";
import Link from "next/link";

interface FilterOption {
  value: string;
  label: string;
}

interface FilterBarProps {
  searchPlaceholder?: string;
  searchValue?: string;
  baseUrl?: string;
  filters?: Array<{
    key: string;
    label: string;
    options: FilterOption[];
    value?: string;
  }>;
  className?: string;
}

export default function FilterBar({
  searchPlaceholder = "Search...",
  searchValue = "",
  baseUrl = "",
  filters = [],
  className,
}: FilterBarProps) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-4 border-b border-border/70 px-5 py-4", className)}>
      <form method="GET" className="flex items-center gap-2">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            name="search"
            placeholder={searchPlaceholder}
            defaultValue={searchValue}
            className="h-9 w-64 pl-10 pr-4 rounded-[10px] border border-input bg-card text-sm text-foreground outline-none transition placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/10"
          />
        </div>
        {filters.map((filter) => (
          <div key={filter.key} className="relative">
            <select
              name={filter.key}
              defaultValue={filter.value ?? ""}
              className="h-9 pl-4 pr-10 rounded-[10px] border border-input bg-card text-sm text-foreground outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10 appearance-none cursor-pointer"
            >
              <option value="">All {filter.label}</option>
              {filter.options.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <Filter className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground pointer-events-none" />
          </div>
        ))}
        <button type="submit" className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted">
          <Filter className="h-3.5 w-3.5" />
          Filter
        </button>
      </form>
    </div>
  );
}
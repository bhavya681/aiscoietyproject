import { cn } from "@/app/lib/utils";

interface StatCardProps {
  label: string;
  value: string | number;
  detail?: string;
  icon?: React.ReactNode;
  trend?: string;
  tone?: "default" | "success" | "warning" | "danger";
  className?: string;
}

export default function StatCard({ label, value, detail, icon, trend, tone = "default", className }: StatCardProps) {
  const dotClasses = {
    default: "bg-muted-foreground/40",
    success: "bg-emerald",
    warning: "bg-amber",
    danger: "bg-destructive",
  }[tone];

  return (
    <div className={cn("rounded-2xl border border-border/80 bg-card p-5 shadow-card", className)}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className={`h-1.5 w-1.5 rounded-full ${dotClasses}`} />
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
          </div>
          <p className="mt-2.5 text-[23px] font-semibold tracking-[-0.03em] text-foreground tabular-nums">{value}</p>
          {detail && <p className="mt-1.5 text-[11px] text-muted-foreground">{detail}</p>}
          {trend && <p className="mt-1 text-xs text-muted-foreground">{trend}</p>}
        </div>
        {icon && <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted/50 text-muted-foreground">{icon}</div>}
      </div>
    </div>
  );
}
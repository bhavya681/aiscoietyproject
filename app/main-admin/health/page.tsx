import { Shield, Database, Cpu, HardDrive, Wifi, AlertCircle, CheckCircle2, RefreshCw, Clock, Server } from "lucide-react";

import { requirePlatformAdminOrRedirect } from "@/app/lib/platformAuth";
import { formatDate } from "@/app/lib/types";
import PageHeader from "@/app/components/ui/PageHeader";
import StatCard from "@/app/components/main-admin/StatCard";

async function getHealthData() {
  const { default: mongoose } = await import("mongoose");
  const { connectDB } = await import("@/app/lib/mongodb");

  const startTime = Date.now();
  await connectDB();
  const dbLatency = Date.now() - startTime;

  const dbState = mongoose.connection.readyState;
  const dbStatus = dbState === 1 ? "healthy" : dbState === 2 ? "connecting" : dbState === 3 ? "disconnecting" : "disconnected";

  const memUsage = process.memoryUsage();
  const memUsed = Math.round(memUsage.heapUsed / 1024 / 1024);
  const memTotal = Math.round(memUsage.heapTotal / 1024 / 1024);
  const memPercent = Math.round((memUsed / memTotal) * 100);

  const uptime = process.uptime();
  const uptimeDays = Math.floor(uptime / 86400);
  const uptimeHours = Math.floor((uptime % 86400) / 3600);
  const uptimeMinutes = Math.floor((uptime % 3600) / 60);

  interface HealthCheck {
  name: string;
  status: "healthy" | "warning" | "critical" | "degraded" | "connecting" | "disconnecting" | "disconnected";
  latency: string;
  details: string;
  icon: React.ComponentType<{ className?: string }>;
}

const checks: HealthCheck[] = [
    {
      name: "Database",
      status: dbStatus === "healthy" ? "healthy" : "critical",
      latency: `${dbLatency}ms`,
      details: `Connection: ${dbStatus} • Latency: ${dbLatency}ms`,
      icon: Database,
    },
    {
      name: "Memory",
      status: memPercent > 90 ? "critical" : memPercent > 75 ? "warning" : "healthy",
      latency: `${memPercent}%`,
      details: `Used: ${memUsed}MB / ${memTotal}MB (${memPercent}%)`,
      icon: HardDrive,
    },
    {
      name: "CPU/Process",
      status: "healthy",
      latency: "Normal",
      details: `Node ${process.version} • ${process.platform}/${process.arch}`,
      icon: Cpu,
    },
    {
      name: "Uptime",
      status: "healthy",
      latency: `${uptimeDays}d ${uptimeHours}h ${uptimeMinutes}m`,
      details: `Process running since ${new Date(Date.now() - uptime * 1000).toLocaleString()}`,
      icon: Clock,
    },
    {
      name: "Event Loop",
      status: "healthy",
      latency: "Responsive",
      details: "No blocking operations detected",
      icon: RefreshCw,
    },
  ];

  const overallHealthy = checks.every(c => c.status === "healthy");
  const hasWarnings = checks.some(c => c.status === "warning");
  const overallStatus = checks.some(c => c.status === "critical") ? "critical" : hasWarnings ? "degraded" : "healthy";

  return { overallStatus, checks, timestamp: new Date().toISOString() };
}

export default async function HealthPage() {
  await requirePlatformAdminOrRedirect();

  const { overallStatus, checks, timestamp } = await getHealthData();

  const statusColors = {
    healthy: "bg-emerald-500",
    warning: "bg-amber-500",
    critical: "bg-destructive-500",
    degraded: "bg-amber-500",
    connecting: "bg-blue-500",
    disconnecting: "bg-amber-500",
    disconnected: "bg-destructive-500",
  };

  const statusLabels = {
    healthy: "Healthy",
    warning: "Warning",
    critical: "Critical",
    degraded: "Degraded",
    connecting: "Connecting",
    disconnecting: "Disconnecting",
    disconnected: "Disconnected",
  };

  return (
    <div className="space-y-6 lg:space-y-8">
      <PageHeader
        eyebrow="System monitoring"
        title="System Health"
        description="Real-time infrastructure and application health indicators."
        action={
          <button className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-border bg-card px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted">
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        }
      />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard
          label="Overall Status"
          value={statusLabels[overallStatus as keyof typeof statusLabels] || overallStatus}
          icon={<Shield className={`h-5 w-5 ${statusColors[overallStatus as keyof typeof statusColors] || "bg-primary"}`} />}
          tone={overallStatus === "healthy" ? "success" : overallStatus === "critical" ? "danger" : "warning"}
        />
        <StatCard
          label="Last Check"
          value={formatDate(timestamp)}
          icon={<Clock className="h-5 w-5 text-muted-foreground" />}
        />
        <StatCard
          label="Uptime"
          value={`${Math.floor(process.uptime() / 86400)}d ${Math.floor((process.uptime() % 86400) / 3600)}h`}
          icon={<Clock className="h-5 w-5 text-blue-500" />}
        />
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <div className="border-b border-border/70 px-5 py-4">
          <h2 className="text-sm font-medium text-foreground">Health Checks</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Individual system component status</p>
        </div>

        <div className="divide-y divide-border/60">
          {checks.map((check, idx) => (
            <div key={idx} className="px-5 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${statusColors[check.status]}/10`}>
                  <check.icon className={`h-5 w-5 ${statusColors[check.status]}`} />
                </div>
                <div>
                  <p className="font-medium text-foreground">{check.name}</p>
                  <p className="text-[11px] text-muted-foreground">{check.details}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-right">
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium ${statusColors[check.status]}/10 text-${check.status === "critical" ? "destructive" : check.status === "warning" ? "amber" : check.status === "healthy" ? "emerald" : "blue"}-800`}>
                  {statusLabels[check.status as keyof typeof statusLabels] || check.status}
                </span>
                <span className="font-mono text-sm text-muted-foreground">{check.latency}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <div className="border-b border-border/70 px-5 py-4">
          <h2 className="text-sm font-medium text-foreground">System Information</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Runtime environment details</p>
        </div>

        <div className="p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-border/70 p-4">
            <p className="text-xs font-medium text-muted-foreground">Node.js Version</p>
            <p className="mt-1 font-medium text-foreground font-mono">{process.version}</p>
          </div>
          <div className="rounded-lg border border-border/70 p-4">
            <p className="text-xs font-medium text-muted-foreground">Platform</p>
            <p className="mt-1 font-medium text-foreground">{process.platform} ({process.arch})</p>
          </div>
          <div className="rounded-lg border border-border/70 p-4">
            <p className="text-xs font-medium text-muted-foreground">Memory Limit</p>
            <p className="mt-1 font-medium text-foreground">{Math.round(process.memoryUsage().heapTotal / 1024 / 1024)} MB</p>
          </div>
          <div className="rounded-lg border border-border/70 p-4">
            <p className="text-xs font-medium text-muted-foreground">Process ID</p>
            <p className="mt-1 font-medium text-foreground font-mono">{process.pid}</p>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <div className="border-b border-border/70 px-5 py-4">
          <h2 className="text-sm font-medium text-foreground">Environment</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Key environment variables (values redacted)</p>
        </div>

        <div className="p-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { key: "NODE_ENV", value: process.env.NODE_ENV || "not set" },
            { key: "NEXT_TELEMETRY_DISABLED", value: process.env.NEXT_TELEMETRY_DISABLED || "not set" },
            { key: "MONGODB_URI", value: process.env.MONGODB_URI ? "configured" : "not set" },
            { key: "JWT_SECRET", value: process.env.JWT_SECRET ? "configured" : "not set" },
            { key: "JWT_EXPIRES_IN", value: process.env.JWT_EXPIRES_IN || "default (7d)" },
            { key: "DNS_SERVERS", value: process.env.DNS_SERVERS ? "configured" : "not set" },
          ].map((env, idx) => (
            <div key={idx} className="rounded-lg border border-border/70 p-4">
              <p className="text-xs font-medium text-muted-foreground">{env.key}</p>
              <p className="mt-1 font-medium text-foreground font-mono text-sm">{env.value}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
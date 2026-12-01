import type { NextRequest } from "next/server";

import { apiError, apiSuccess } from "@/app/lib/apiResponse";
import { checkRateLimit } from "@/app/lib/rateLimit";
import { requirePlatformAdmin } from "@/app/lib/platformAuth";
import { connectDB } from "@/app/lib/mongodb";
import mongoose from "mongoose";

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePlatformAdmin(request);

    if (!gate.ok) {
      return gate.response;
    }

    const { context } = gate;
    const rate = await checkRateLimit(
      `platform-health:${context.auth.userId}`,
      30,
      60 * 1000
    );

    if (!rate.allowed) {
      return apiError("Too many requests. Please try again later.", 429);
    }

    const startTime = Date.now();
    await connectDB();
    const dbLatency = Date.now() - startTime;

    const dbState = mongoose.connection.readyState;
    const dbStatus = dbState === 1 ? "healthy" : dbState === 2 ? "connecting" : dbState === 3 ? "disconnecting" : "disconnected";

    const healthChecks = {
      database: {
        status: dbStatus,
        latency: `${dbLatency}ms`,
        healthy: dbStatus === "healthy" && dbLatency < 1000,
      },
      memory: {
        used: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        total: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
        external: Math.round(process.memoryUsage().external / 1024 / 1024),
      },
      uptime: {
        seconds: Math.floor(process.uptime()),
        human: formatUptime(process.uptime()),
      },
      node: {
        version: process.version,
        platform: process.platform,
        arch: process.arch,
      },
    };

    const overallHealthy = healthChecks.database.healthy;

    return apiSuccess(
      {
        status: overallHealthy ? "healthy" : "degraded",
        checks: healthChecks,
        timestamp: new Date().toISOString(),
      },
      "Health check completed.",
      200
    );
  } catch (error) {
    console.error("Platform health error:", error);
    return apiError("Health check failed.", 500);
  }
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (secs || parts.length === 0) parts.push(`${secs}s`);
  return parts.join(" ");
}
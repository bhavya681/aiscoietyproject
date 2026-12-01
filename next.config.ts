import type { NextConfig } from "next";

/**
 * CORS for the public JSON API.
 *
 * The mobile client authenticates with `Authorization: Bearer`, so requests
 * are not credentialed: a wildcard origin is correct and avoids the browser
 * rule that forbids `*` together with `Access-Control-Allow-Credentials`.
 * The browser app keeps using its same-origin httpOnly cookie.
 *
 * These headers are emitted by `next dev` and on Vercel alike, unlike
 * `vercel.json` which only applies after deployment.
 */
const corsHeaders = [
  { key: "Access-Control-Allow-Origin", value: "*" },
  {
    key: "Access-Control-Allow-Methods",
    value: "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  },
  {
    key: "Access-Control-Allow-Headers",
    value: "Content-Type, X-Client-Platform, Authorization",
  },
  { key: "Access-Control-Max-Age", value: "86400" },
];

// Node.js built-in modules that mongoose/mongodb depend on
// These should be excluded from client-side bundles
const nodeBuiltins = [
  "async_hooks",
  "child_process",
  "dns",
  "fs",
  "fs/promises",
  "net",
  "tls",
  "timers",
  "timers/promises",
  "diagnostics_channel",
];

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/api/:path*",
        headers: corsHeaders,
      },
    ];
  },
  // Exclude Node.js builtins from client-side bundles
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.fallback = {
        ...config.resolve.fallback,
        ...Object.fromEntries(nodeBuiltins.map((mod) => [mod, false])),
      };
    }
    // Handle node: scheme imports
    config.resolve.alias = {
      ...config.resolve.alias,
      "node:fs": false,
      "node:dns": false,
      "node:diagnostics_channel": false,
    };
    return config;
  },
};

export default nextConfig;
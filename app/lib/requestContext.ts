import { randomUUID } from "node:crypto";

import type { NextRequest } from "next/server";

export function getRequestId(request: NextRequest): string {
  const supplied = request.headers.get("x-request-id");

  if (supplied && /^[a-zA-Z0-9-]{1,64}$/.test(supplied)) {
    return supplied;
  }

  return randomUUID();
}

export function getClientPlatform(
  request: NextRequest
): "mobile" | "web" {
  return request.headers.get("x-client-platform") === "mobile"
    ? "mobile"
    : "web";
}

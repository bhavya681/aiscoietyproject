import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));

const MOCKS = {
  "next/navigation": "tests/mocks/next-navigation.mjs",
  "next/headers": "tests/mocks/next-headers.mjs",
  "next/server": "tests/mocks/next-server.mjs",
};

const EXTS = ["", ".ts", ".tsx", ".mts", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js"];

function firstExisting(base) {
  for (const ext of EXTS) {
    const candidate = base + ext;
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const base = path.join(root, specifier.slice(2));
    const found = firstExisting(base);
    if (found) {
      return { url: pathToFileURL(found).href, shortCircuit: true };
    }
  }

  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const parentPath = context.parentURL ? fileURLToPath(context.parentURL) : path.join(root, "index.mjs");
    const base = path.resolve(path.dirname(parentPath), specifier);
    const found = firstExisting(base);
    if (found) {
      return { url: pathToFileURL(found).href, shortCircuit: true };
    }
  }

  if (MOCKS[specifier] && process.env.TEST_NEXT_MOCKS === "1") {
    return { url: pathToFileURL(path.join(root, MOCKS[specifier])).href, shortCircuit: true };
  }

  return nextResolve(specifier, context);
}
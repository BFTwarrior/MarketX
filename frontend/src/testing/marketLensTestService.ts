import { resolve } from "node:path";

export function isCompatibleMarketLensTestService(
  value: unknown,
  expectedProjectRoot: string,
  platform = process.platform,
): boolean {
  if (!value || typeof value !== "object") return false;
  const identity = value as Record<string, unknown>;
  if (
    identity.service !== "marketlens" ||
    identity.apiVersion !== 1 ||
    identity.status !== "ready" ||
    typeof identity.projectRoot !== "string" ||
    identity.projectRoot.trim() === ""
  ) {
    return false;
  }

  const actualRoot = resolve(identity.projectRoot);
  const expectedRoot = resolve(expectedProjectRoot);
  return platform === "win32"
    ? actualRoot.toLowerCase() === expectedRoot.toLowerCase()
    : actualRoot === expectedRoot;
}

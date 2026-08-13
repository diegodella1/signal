import "server-only";

import { ServiceError } from "@/lib/api/errors";

const providerHosts = new Set([
  "api.jamendo.com",
  "collectionapi.metmuseum.org",
  "api.artic.edu",
  "images-api.nasa.gov",
  "api.openai.com",
]);

export function assertAllowedProviderUrl(value: string, extraHosts: string[] = []) {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new ServiceError("PROVIDER_URL_REJECTED", "Provider URL must use HTTPS.", 400);
  if (!providerHosts.has(url.hostname) && !extraHosts.includes(url.hostname)) {
    throw new ServiceError("PROVIDER_URL_REJECTED", "Provider host is not allowlisted.", 400);
  }
  if (url.username || url.password) throw new ServiceError("PROVIDER_URL_REJECTED", "Provider URL credentials are forbidden.", 400);
  return url;
}

export async function fetchProviderJson<T>(url: URL | string, schema: { parse(value: unknown): T }, timeoutMs = 12_000): Promise<T> {
  const safeUrl = assertAllowedProviderUrl(url.toString());
  const response = await fetch(safeUrl, {
    headers: { Accept: "application/json", "User-Agent": "SIGNAL/0.1 (non-commercial radio catalog)" },
    signal: AbortSignal.timeout(timeoutMs),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) throw new ServiceError("PROVIDER_HTTP_ERROR", `Provider returned ${response.status}.`, 502, true);
  return schema.parse(await response.json());
}

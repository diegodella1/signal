import "server-only";

import type { VisualAsset, VisualProviderName } from "@/lib/domain/types";

const imageHosts: Record<VisualProviderName, ReadonlySet<string>> = {
  AIC: new Set(["www.artic.edu"]),
  MET: new Set(["images.metmuseum.org"]),
  NASA: new Set(["images-assets.nasa.gov"]),
  SIGNAL: new Set(),
};

export function visualImageCandidates(visual: VisualAsset) {
  return [...new Set([visual.thumbnailUrl, visual.imageUrl].filter((value): value is string => Boolean(value)))];
}

export function assertAllowedVisualImageUrl(provider: VisualProviderName, value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    !imageHosts[provider].has(url.hostname)
  ) {
    throw new Error("Visual image URL is not allowed.");
  }
  return url;
}

export async function fetchVisualImage(visual: VisualAsset, timeoutMs = 15_000): Promise<Response | null> {
  for (const candidate of visualImageCandidates(visual)) {
    if (candidate.startsWith("/")) return null;
    let url: URL;
    try {
      url = assertAllowedVisualImageUrl(visual.provider, candidate);
    } catch {
      continue;
    }
    try {
      const response = await fetch(url, {
        cache: "no-store",
        redirect: "error",
        headers: {
          Accept: "image/avif,image/webp,image/*",
          "User-Agent": "SIGNAL/0.1 visual delivery",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
      const contentLength = Number(response.headers.get("content-length") ?? 0);
      if (response.ok && contentType.startsWith("image/") && (!contentLength || contentLength <= 20 * 1024 * 1024)) {
        return response;
      }
      await response.body?.cancel();
    } catch {
      // Try the full image when a provider's dedicated thumbnail is stale.
    }
  }
  return null;
}

export async function visualImageIsAvailable(visual: VisualAsset, timeoutMs = 15_000) {
  if (visualImageCandidates(visual).some((candidate) => candidate.startsWith("/"))) return visual.provider === "SIGNAL";
  const response = await fetchVisualImage(visual, timeoutMs);
  if (!response) return false;
  await response.body?.cancel();
  return true;
}

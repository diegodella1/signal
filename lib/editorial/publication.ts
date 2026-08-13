import { ServiceError } from "@/lib/api/errors";
import { AUTOMATIC_NEWS_CONFIDENCE } from "@/lib/editorial/automation";

type PublicationInput = {
  audioAssetCount: number;
  confidence: number;
  sensitivity: "LOW" | "MEDIUM" | "HIGH";
  sourceClaims: unknown;
  sourceUrls?: string[];
  sourcePublishers?: string[];
};

export type PublicationBlocker = {
  code: "AUDIO_REQUIRED" | "CONFIDENCE_TOO_LOW" | "SOURCES_REQUIRED" | "CORROBORATION_REQUIRED";
  message: string;
};

export function collectEditorialSourceUrls(sourceClaims: unknown, explicitUrls: string[] = []) {
  const urls = new Set(explicitUrls.filter(Boolean));
  if (!Array.isArray(sourceClaims)) return urls;
  for (const claim of sourceClaims) {
    if (!claim || typeof claim !== "object") continue;
    if ("supportingUrl" in claim && typeof claim.supportingUrl === "string") urls.add(claim.supportingUrl);
    if ("sourceUrls" in claim && Array.isArray(claim.sourceUrls)) {
      for (const url of claim.sourceUrls) if (typeof url === "string") urls.add(url);
    }
  }
  return urls;
}

export function claimsUseOnlyLinkedSources(sourceClaims: unknown, linkedUrls: string[]) {
  const claimedUrls = collectEditorialSourceUrls(sourceClaims);
  const allowedUrls = new Set(linkedUrls);
  return claimedUrls.size > 0 && [...claimedUrls].every((url) => allowedUrls.has(url));
}

export function getEditorialPublicationBlocker(input: PublicationInput): PublicationBlocker | null {
  if (input.audioAssetCount === 0) return { code: "AUDIO_REQUIRED", message: "Generate speech before publishing." };
  if (input.confidence < AUTOMATIC_NEWS_CONFIDENCE) {
    return { code: "CONFIDENCE_TOO_LOW", message: "Confidence must be at least 85% to publish." };
  }
  const claimedUrls = collectEditorialSourceUrls(input.sourceClaims);
  if (claimedUrls.size === 0) return { code: "SOURCES_REQUIRED", message: "At least one verified source is required to publish." };
  if (input.sourceUrls?.length && !claimsUseOnlyLinkedSources(input.sourceClaims, input.sourceUrls)) {
    return { code: "SOURCES_REQUIRED", message: "Every claim must reference a linked verified source." };
  }
  const corroborationCount = input.sourcePublishers?.length
    ? new Set(input.sourcePublishers.map((publisher) => publisher?.trim().toLowerCase()).filter(Boolean)).size
    : claimedUrls.size;
  if (input.sensitivity === "HIGH" && corroborationCount < 2) {
    return { code: "CORROBORATION_REQUIRED", message: "High-sensitivity items require 2 independent sources." };
  }
  return null;
}

export function assertEditorialCanPublish(input: PublicationInput) {
  const blocker = getEditorialPublicationBlocker(input);
  if (blocker) throw new ServiceError(blocker.code, blocker.message, 409);
}

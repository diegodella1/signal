import type { Track, VisualAsset } from "@/lib/domain/types";

export type RightsGateResult = { allowed: true } | { allowed: false; reason: string };

const MAX_RIGHTS_AGE_MS = 30 * 24 * 60 * 60 * 1_000;

export function canActivateTrack(track: Track, now = new Date()): RightsGateResult {
  if (!track.streamUrl.startsWith("https://") && !track.streamUrl.startsWith("/api/demo/")) {
    return { allowed: false, reason: "STREAM_NOT_HTTPS" };
  }
  if (!track.licenseUrl || !track.creditLine) {
    return { allowed: false, reason: "RIGHTS_METADATA_MISSING" };
  }
  if (!track.rightsCheckedAt) return { allowed: false, reason: "RIGHTS_NOT_CHECKED" };
  const checkedAt = new Date(track.rightsCheckedAt);
  if (Number.isNaN(checkedAt.getTime()) || now.getTime() - checkedAt.getTime() > MAX_RIGHTS_AGE_MS) {
    return { allowed: false, reason: "RIGHTS_CHECK_STALE" };
  }
  if (track.durationSec < 120 || track.durationSec > 600) {
    return { allowed: false, reason: "DURATION_OUT_OF_RANGE" };
  }
  return { allowed: true };
}

export function canDisplayVisual(visual: VisualAsset): RightsGateResult {
  if (visual.rightsStatus === "UNKNOWN") return { allowed: false, reason: "RIGHTS_UNKNOWN" };
  if (!visual.safeForDisplay) return { allowed: false, reason: "NOT_REVIEWED_SAFE" };
  if (!visual.creditLine || !visual.sourceUrl) {
    return { allowed: false, reason: "ATTRIBUTION_MISSING" };
  }
  if (visual.rightsStatus === "LICENSED" && !visual.licenseUrl) {
    return { allowed: false, reason: "LICENSE_URL_MISSING" };
  }
  return { allowed: true };
}

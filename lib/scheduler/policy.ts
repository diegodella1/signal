import type { NewsMode } from "@/lib/domain/types";

export type ModePolicy = {
  newsTargetGapMinutes: number;
  minimumTracksBetweenSpeech: number;
  speechCeilingSeconds: number;
};

export const MODE_POLICIES: Record<NewsMode, ModePolicy> = {
  LESS: { newsTargetGapMinutes: 55, minimumTracksBetweenSpeech: 4, speechCeilingSeconds: 180 },
  BALANCED: { newsTargetGapMinutes: 28, minimumTracksBetweenSpeech: 3, speechCeilingSeconds: 300 },
  MORE: { newsTargetGapMinutes: 16, minimumTracksBetweenSpeech: 2, speechCeilingSeconds: 420 },
};

export const CULTURE_TARGET_GAP_MINUTES = 45;

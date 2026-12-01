import type { EditorialStatus } from "@/lib/domain/types";

export const AUTOMATIC_NEWS_CONFIDENCE = 0.85;

export function decideNewsBuildStatus(input: {
  profileFit: boolean;
  confidence: number;
  sensitivity: "LOW" | "MEDIUM" | "HIGH";
  automationEnabled: boolean;
}): EditorialStatus {
  if (!input.profileFit) return "REJECTED";
  if (!input.automationEnabled || input.confidence < AUTOMATIC_NEWS_CONFIDENCE || input.sensitivity === "HIGH") {
    return "REVIEW";
  }
  return "APPROVED";
}

import type { EditorialCandidate } from "@/lib/domain/types";

export type NewsFeedSummary = {
  id: string;
  publisher: string;
  url: string;
  quality: number;
  active: boolean;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastImportedCount: number;
  createdAt: string;
  updatedAt: string;
};

export type AdminEditorialSource = {
  id: string;
  publisher: string;
  title: string;
  url: string;
  publishedAt: string | null;
  retrievedAt: string;
};

export type AdminEditorialItem = EditorialCandidate & {
  sources: AdminEditorialSource[];
  automationDecision: {
    profileFit: boolean | null;
    profileReason: string | null;
  };
};

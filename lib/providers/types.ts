export type ImportedTrack = {
  providerId: string;
  title: string;
  artistId: string;
  artistName: string;
  albumId: string | null;
  albumName: string | null;
  durationSec: number;
  streamUrl: string;
  artworkUrl: string | null;
  sourceUrl: string;
  licenseUrl: string;
  licenseCode: string;
  creditLine: string;
  tags: string[];
  popularity: number | null;
  active: boolean;
  rightsCheckedAt: Date;
  metadata: Record<string, unknown>;
};

export type ImportedVisual = {
  provider: "MET" | "AIC" | "NASA";
  providerId: string;
  sourceUrl: string;
  imageUrl: string;
  thumbnailUrl: string | null;
  title: string;
  creator: string | null;
  dateLabel: string | null;
  medium: string | null;
  department: string | null;
  description: string | null;
  rightsStatus: "PUBLIC_DOMAIN" | "US_GOV_WORK" | "LICENSED" | "UNKNOWN";
  licenseUrl: string | null;
  creditLine: string;
  rightsNotes: string | null;
  width: number | null;
  height: number | null;
  tags: string[];
  safeForDisplay: boolean;
  metadata: Record<string, unknown>;
};

export interface VisualProviderAdapter {
  readonly name: ImportedVisual["provider"];
  search(query: string, limit: number): Promise<ImportedVisual[]>;
}

export type EditorialDraft = {
  title: string;
  dek: string;
  radioScript: string;
  webBodyMd: string;
  topics: string[];
  entities: string[];
  places: string[];
  claims: Array<{ text: string; sourceUrls: string[] }>;
  confidence: number;
  sensitivity: "LOW" | "MEDIUM" | "HIGH";
};

export type EditorialVerification = EditorialDraft & {
  profileFit: boolean;
  profileReason: string;
};

export interface EditorialModel {
  generate(system: string, input: Record<string, unknown>): Promise<EditorialDraft>;
  verify(system: string, draft: EditorialDraft, sources: Array<Record<string, unknown>>): Promise<EditorialVerification>;
}

export type SpeechResult = { bytes: Uint8Array; mimeType: "audio/mpeg"; model: string; voice: string };

export interface TtsProvider {
  synthesize(script: string): Promise<SpeechResult>;
}

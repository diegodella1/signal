export type NewsMode = "LESS" | "BALANCED" | "MORE";
export type EditorialKind = "NEWS" | "CULTURE";
export type BoundaryKind = "track_ended" | "editorial_ended";

export type Track = {
  id: string;
  providerId: string;
  title: string;
  artistId: string;
  artistName: string;
  albumId?: string | null;
  albumName?: string | null;
  durationSec: number;
  streamUrl: string;
  artworkUrl?: string | null;
  sourceUrl: string;
  licenseUrl: string;
  licenseCode?: string | null;
  creditLine: string;
  tags: string[];
  curatorRating: number;
  bpm?: number | null;
  energy?: number | null;
  brightness?: number | null;
  danceability?: number | null;
  popularity?: number | null;
  visualMatchCoverage?: number | null;
  active: boolean;
  rightsCheckedAt?: string | null;
};

export type VisualProviderName = "MET" | "AIC" | "NASA" | "SIGNAL";
export type VisualRightsStatus = "PUBLIC_DOMAIN" | "US_GOV_WORK" | "LICENSED" | "UNKNOWN";

export type VisualAsset = {
  id: string;
  provider: VisualProviderName;
  providerId: string;
  sourceUrl: string;
  imageUrl: string;
  thumbnailUrl?: string | null;
  title: string;
  creator?: string | null;
  dateLabel?: string | null;
  medium?: string | null;
  department?: string | null;
  description?: string | null;
  rightsStatus: VisualRightsStatus;
  licenseUrl?: string | null;
  creditLine: string;
  rightsNotes?: string | null;
  width?: number | null;
  height?: number | null;
  dominantColors: string[];
  brightness?: number | null;
  visualEnergy?: number | null;
  density?: number | null;
  tags: string[];
  moodTags: string[];
  safeForDisplay: boolean;
  reviewedAt?: string | null;
};

export type EditorialStatus =
  | "DRAFT"
  | "REVIEW"
  | "APPROVED"
  | "PUBLISHED"
  | "REJECTED"
  | "EXPIRED"
  | "TTS_FAILED";

export type CultureFranchise =
  | "RABBIT_HOLE"
  | "RIGHT_NOW"
  | "THING_YOURE_LOOKING_AT"
  | "SOMEWHERE_IN_THE_WORLD"
  | "WORTH_KNOWING";

export type Claim = {
  id: string;
  assertion: string;
  supportingUrl: string;
  sourceTitle: string;
  publisher: string;
  publishedAt?: string | null;
  retrievedAt: string;
  confidence: number;
};

export type Shot = {
  order: number;
  durationSec: number;
  caption: string;
  visualId?: string;
  musicRequired: false;
};

export type EditorialCandidate = {
  id: string;
  kind: EditorialKind;
  franchise?: CultureFranchise | null;
  slug?: string | null;
  title: string;
  dek?: string | null;
  hook?: string | null;
  radioScript: string;
  webBodyMd?: string | null;
  socialScript?: string | null;
  socialCaption?: string | null;
  shotList?: Shot[];
  durationSec: number;
  audioUrl?: string | null;
  primaryVisualId?: string | null;
  visual?: VisualAsset | null;
  topics: string[];
  score: number;
  confidence: number;
  sensitivity: "LOW" | "MEDIUM" | "HIGH";
  status: EditorialStatus;
  validFrom: string;
  expiresAt?: string | null;
  evergreen?: boolean;
  sourceClaims?: Claim[];
  sourceUrls?: string[];
};

export type SessionEvent = {
  type: "TRACK" | "EDITORIAL" | "VISUAL" | "RECOVERY";
  objectId?: string;
  providerObjectId?: string;
  artistId?: string;
  albumId?: string | null;
  creator?: string | null;
  provider?: VisualProviderName;
  topicKeys?: string[];
  occurredAt: string;
  durationSec?: number;
};

export type SessionSnapshot = {
  id: string;
  newsMode: NewsMode;
  startedAt: string;
  lastNewsAt: string | null;
  lastCultureAt: string | null;
  lastEditorialKind: EditorialKind | null;
  recentEvents: SessionEvent[];
  queueRevision: number;
};

export type MusicDecision = {
  type: "music";
  track: Track;
  visuals?: VisualAsset[];
  queueRevision: number;
};

export type EditorialDecision = {
  type: "editorial";
  item: EditorialCandidate;
  audio: { url: string; durationSec: number; transcript: string };
  visual?: VisualAsset | null;
  queueRevision: number;
};

export type BoundaryDecision = MusicDecision | EditorialDecision;

export type NewsHeadline = {
  id: string;
  title: string;
  publisher: string;
  publishedAt: string | null;
};

export type LiveWeather = {
  city: string;
  temperatureC: number;
  weatherCode: number;
  isDay: boolean;
};

export type LiveFxRate = {
  currency: string;
  rate: number;
};

export type LiveHudData = {
  weather: LiveWeather[];
  fxRates: LiveFxRate[];
  fxDate: string | null;
  updatedAt: string;
};

type BroadcastSegmentTiming = {
  segmentId: string;
  startsAt: string;
  endsAt: string;
  offsetSec: number;
};

export type MusicBroadcastSegment = BroadcastSegmentTiming & {
  type: "music";
  track: Track;
  visuals: VisualAsset[];
};

export type EditorialBroadcastSegment = BroadcastSegmentTiming & {
  type: "editorial";
  item: EditorialCandidate;
  visuals: VisualAsset[];
};

export type BroadcastSegmentState = MusicBroadcastSegment | EditorialBroadcastSegment;

export type StationState = {
  serverUtc: string;
  scheduleRevision: number;
  current: BroadcastSegmentState;
  next: BroadcastSegmentState | null;
  newsHeadlines: NewsHeadline[];
  stationStatus: "LIVE" | "DEMO" | "DEGRADED";
  featureFlags: {
    news: boolean;
    culture: boolean;
    captions: boolean;
    analytics: boolean;
  };
};

import type { EditorialCandidate, SessionSnapshot, Track, VisualAsset } from "@/lib/domain/types";

export function getMockTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    providerId: "track-1",
    title: "Soft Geometry",
    artistId: "artist-1",
    artistName: "North Window",
    albumId: "album-1",
    albumName: "Rooms",
    durationSec: 240,
    streamUrl: "https://example.test/audio.mp3",
    sourceUrl: "https://example.test/track",
    licenseUrl: "https://creativecommons.org/licenses/by-nc/4.0/",
    licenseCode: "CC BY-NC 4.0",
    creditLine: "Soft Geometry — North Window · CC BY-NC 4.0",
    tags: ["ambient", "electronic"],
    curatorRating: 0.8,
    energy: 0.35,
    brightness: 0.45,
    popularity: 0.4,
    visualMatchCoverage: 0.8,
    active: true,
    rightsCheckedAt: "2026-08-12T00:00:00.000Z",
    ...overrides,
  };
}

export function getMockVisual(overrides: Partial<VisualAsset> = {}): VisualAsset {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    provider: "MET",
    providerId: "visual-1",
    sourceUrl: "https://example.test/art",
    imageUrl: "/fallback/field-01.svg",
    title: "Night Field",
    creator: "Unknown maker",
    dateLabel: "circa 1900",
    rightsStatus: "PUBLIC_DOMAIN",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
    creditLine: "Night Field · Public domain",
    dominantColors: ["#101826"],
    brightness: 0.3,
    visualEnergy: 0.25,
    density: 0.5,
    tags: ["abstraction", "geometry"],
    moodTags: ["contemplative", "geometric"],
    safeForDisplay: true,
    reviewedAt: "2026-08-12T00:00:00.000Z",
    ...overrides,
  };
}

export function getMockEditorial(
  overrides: Partial<EditorialCandidate> = {},
): EditorialCandidate {
  return {
    id: "20000000-0000-4000-8000-000000000001",
    kind: "NEWS",
    title: "A measured update",
    radioScript: "A short, calm and fully sourced update for the listener.",
    durationSec: 30,
    audioUrl: "/api/demo/audio/editorial",
    topics: ["science"],
    score: 0.9,
    confidence: 0.95,
    sensitivity: "LOW",
    status: "PUBLISHED",
    validFrom: "2026-08-12T00:00:00.000Z",
    ...overrides,
  };
}

export function getMockSession(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    id: "30000000-0000-4000-8000-000000000001",
    newsMode: "BALANCED",
    startedAt: "2026-08-12T10:00:00.000Z",
    lastNewsAt: "2026-08-12T10:00:00.000Z",
    lastCultureAt: "2026-08-12T10:00:00.000Z",
    lastEditorialKind: null,
    recentEvents: [],
    queueRevision: 1,
    ...overrides,
  };
}

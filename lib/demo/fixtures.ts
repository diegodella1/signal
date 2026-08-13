import type { EditorialCandidate, Track, VisualAsset } from "@/lib/domain/types";

const id = (group: number, value: number) =>
  `${group.toString().padStart(8, "0")}-0000-4000-8000-${value.toString().padStart(12, "0")}`;

const trackNames = [
  ["Soft Geometry", "North Window", "ambient", 0.24],
  ["Night Transit", "Atlas Minor", "jazz", 0.46],
  ["Pale Receiver", "Common Islands", "electronic", 0.52],
  ["Antenna Garden", "Yarrow", "acoustic", 0.31],
  ["Slow Meridian", "Mica Assembly", "ambient", 0.18],
  ["Public Light", "Sunday Index", "jazz", 0.55],
  ["Low Orbit Study", "Tessellate", "electronic", 0.61],
  ["Quiet Machinery", "Harbor Static", "ambient", 0.36],
  ["Paper Horizon", "Field Notes", "acoustic", 0.28],
  ["Afterimage", "Sable Circuit", "electronic", 0.66],
  ["Room Tone", "Small Hours", "jazz", 0.4],
  ["Distant Weather", "The Cartographers", "ambient", 0.22],
] as const;

export const demoTracks: Track[] = trackNames.map(([title, artistName, genre, energy], index) => ({
  id: id(0, index + 1),
  providerId: `demo-track-${index + 1}`,
  title,
  artistId: `demo-artist-${index + 1}`,
  artistName,
  albumId: `demo-album-${Math.floor(index / 2) + 1}`,
  albumName: "SIGNAL Transmission Tests",
  durationSec: 16 + (index % 3) * 2,
  streamUrl: `/api/demo/audio/track-${index + 1}`,
  artworkUrl: null,
  sourceUrl: "/about#demo-mode",
  licenseUrl: "/about#demo-mode",
  licenseCode: "DEMO ONLY",
  creditLine: `${title} — ${artistName} · synthetic SIGNAL demo tone`,
  tags: [genre],
  curatorRating: 0.62 + (index % 4) * 0.08,
  bpm: 62 + index * 4,
  energy,
  brightness: 0.25 + (index % 5) * 0.12,
  danceability: 0.2 + (index % 4) * 0.13,
  popularity: 0.5,
  visualMatchCoverage: 1,
  active: true,
  rightsCheckedAt: "2026-08-12T00:00:00.000Z",
}));

const visualNames = [
  ["Ultramarine Interval", "#0d1c2e", "#31546f", "contemplative"],
  ["Vermilion Index", "#26100d", "#a73c25", "dramatic"],
  ["Green Frequency", "#0c1c17", "#416f5c", "organic"],
  ["Lunar Archive", "#101014", "#777b87", "cosmic"],
  ["Amber Grid", "#21190d", "#936d28", "geometric"],
  ["Violet Static", "#171121", "#5b456d", "intimate"],
] as const;

export const demoVisuals: VisualAsset[] = visualNames.map(
  ([title, dark, light, mood], index) => ({
    id: id(1, index + 1),
    provider: "SIGNAL",
    providerId: `fallback-${index + 1}`,
    sourceUrl: "/about#demo-mode",
    imageUrl: `/fallback/field-${String(index + 1).padStart(2, "0")}.svg`,
    thumbnailUrl: `/fallback/field-${String(index + 1).padStart(2, "0")}.svg`,
    title,
    creator: `SIGNAL Studio ${index + 1}`,
    dateLabel: "2026",
    medium: "Generative vector field",
    description: "Bundled offline fallback used only when provider imagery is unavailable.",
    rightsStatus: "LICENSED",
    licenseUrl: "/about#demo-mode",
    creditLine: `${title} · original SIGNAL fallback`,
    rightsNotes: "Original fallback artwork bundled with SIGNAL.",
    width: 1920,
    height: 1080,
    dominantColors: [dark, light],
    brightness: 0.2 + index * 0.1,
    visualEnergy: 0.2 + (index % 4) * 0.18,
    density: 0.45,
    tags: [index % 2 === 0 ? "abstraction" : "design", index % 3 === 0 ? "cosmic" : "geometry"],
    moodTags: [mood],
    safeForDisplay: true,
    reviewedAt: "2026-08-12T00:00:00.000Z",
  }),
);

const newsTitles = [
  "A telescope archive opens a new public dataset",
  "A museum completes a long-running conservation study",
  "Researchers publish a clearer climate measurement",
  "A small software standard reaches broad adoption",
  "An observatory releases a new map of the night sky",
  "A public library digitizes a rare design collection",
] as const;

export const demoNews: EditorialCandidate[] = newsTitles.map((title, index) => ({
  id: id(2, index + 1),
  kind: "NEWS",
  title,
  radioScript:
    "This is a declared fixture, used to test SIGNAL's pacing and transitions. Production news appears only after source validation, factual review, and cached speech generation.",
  durationSec: 18,
  audioUrl: `/api/demo/audio/news-${index + 1}`,
  topics: [`demo-news-${index + 1}`],
  score: 0.8,
  confidence: 1,
  sensitivity: "LOW",
  status: "PUBLISHED",
  validFrom: "2026-01-01T00:00:00.000Z",
  expiresAt: "2030-01-01T00:00:00.000Z",
  sourceUrls: ["/about#demo-mode"],
  sourceClaims: [],
}));

export const demoCulture: EditorialCandidate[] = Array.from({ length: 18 }, (_, index) => {
  const rabbit = index < 12;
  return {
    id: id(3, index + 1),
    kind: "CULTURE",
    franchise: rabbit ? "RABBIT_HOLE" : "RIGHT_NOW",
    slug: `demo-signal-${index + 1}`,
    title: rabbit ? `Rabbit Hole No. ${index + 1}` : `Right Now No. ${index - 11}`,
    dek: "A declared editorial fixture for validating the reusable SIGNAL format.",
    hook: "One small discovery before the music returns.",
    radioScript:
      "One rabbit hole before we go back to the music. This declared fixture tests editorial timing, captions, imagery, attribution, and the clean return to the next track.",
    webBodyMd:
      "This is a **declared demo fixture**, not a reported cultural story. It exists so the complete radio, permalink, caption, attribution, and social-data flows can run without external credentials. Production records must include reviewed claims and reliable sources.",
    socialScript: "A declared SIGNAL fixture demonstrating one reusable editorial record across channels.",
    socialCaption: "Demo fixture · SIGNAL",
    shotList: [
      { order: 1, durationSec: 8, caption: "One small discovery", visualId: id(1, (index % 6) + 1), musicRequired: false },
    ],
    durationSec: 20,
    audioUrl: `/api/demo/audio/culture-${index + 1}`,
    primaryVisualId: id(1, (index % 6) + 1),
    visual: demoVisuals[index % demoVisuals.length],
    topics: [`demo-culture-${index + 1}`],
    score: 0.82,
    confidence: 1,
    sensitivity: "LOW",
    status: "PUBLISHED",
    validFrom: "2026-01-01T00:00:00.000Z",
    expiresAt: rabbit ? null : "2030-01-01T00:00:00.000Z",
    evergreen: rabbit,
    sourceUrls: ["/about#demo-mode"],
    sourceClaims: [],
  } satisfies EditorialCandidate;
});

export function getDemoSignal(slug: string) {
  return demoCulture.find((item) => item.slug === slug);
}

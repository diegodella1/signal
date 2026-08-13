import type {
  AudioAsset as DbAudioAsset,
  EditorialItem as DbEditorialItem,
  Track as DbTrack,
  VisualAsset as DbVisualAsset,
} from "@/generated/prisma/client";
import type { EditorialCandidate, Track, VisualAsset } from "@/lib/domain/types";

type EditorialWithRelations = DbEditorialItem & {
  primaryVisual?: DbVisualAsset | null;
  audioAssets?: DbAudioAsset[];
};

const numberOrNull = (value: { toNumber(): number } | null) => value?.toNumber() ?? null;

export function mapTrack(track: DbTrack): Track {
  return {
    id: track.id,
    providerId: track.providerId,
    title: track.title,
    artistId: track.artistId,
    artistName: track.artistName,
    albumId: track.albumId,
    albumName: track.albumName,
    durationSec: track.durationSec,
    streamUrl: track.streamUrl,
    artworkUrl: track.artworkUrl,
    sourceUrl: track.sourceUrl,
    licenseUrl: track.licenseUrl,
    licenseCode: track.licenseCode,
    creditLine: track.creditLine,
    tags: track.tags,
    curatorRating: track.curatorRating.toNumber(),
    bpm: numberOrNull(track.bpm),
    energy: numberOrNull(track.energy),
    brightness: numberOrNull(track.brightness),
    danceability: numberOrNull(track.danceability),
    popularity: numberOrNull(track.popularity),
    visualMatchCoverage: numberOrNull(track.visualMatchCoverage),
    active: track.active,
    rightsCheckedAt: track.rightsCheckedAt?.toISOString() ?? null,
  };
}

export function mapVisual(visual: DbVisualAsset): VisualAsset {
  return {
    id: visual.id,
    provider: visual.provider,
    providerId: visual.providerId,
    sourceUrl: visual.sourceUrl,
    imageUrl: visual.imageUrl,
    thumbnailUrl: visual.thumbnailUrl,
    title: visual.title,
    creator: visual.creator,
    dateLabel: visual.dateLabel,
    medium: visual.medium,
    department: visual.department,
    description: visual.description,
    rightsStatus: visual.rightsStatus,
    licenseUrl: visual.licenseUrl,
    creditLine: visual.creditLine,
    rightsNotes: visual.rightsNotes,
    width: visual.width,
    height: visual.height,
    dominantColors: visual.dominantColors,
    brightness: numberOrNull(visual.brightness),
    visualEnergy: numberOrNull(visual.visualEnergy),
    density: numberOrNull(visual.density),
    tags: visual.tags,
    moodTags: visual.moodTags,
    safeForDisplay: visual.safeForDisplay,
    reviewedAt: visual.reviewedAt?.toISOString() ?? null,
  };
}

export function mapEditorial(item: EditorialWithRelations): EditorialCandidate {
  const audio = item.audioAssets?.[0];
  return {
    id: item.id,
    kind: item.kind,
    franchise: item.franchise as EditorialCandidate["franchise"],
    slug: item.slug,
    title: item.title,
    dek: item.dek,
    hook: item.hook,
    radioScript: item.radioScript,
    webBodyMd: item.webBodyMd,
    socialScript: item.socialScript,
    socialCaption: item.socialCaption,
    shotList: item.shotList as EditorialCandidate["shotList"],
    durationSec: audio ? Math.ceil(audio.durationMs / 1_000) : 0,
    audioUrl: audio ? `/api/audio/${audio.id}` : null,
    primaryVisualId: item.primaryVisualId,
    visual: item.primaryVisual ? mapVisual(item.primaryVisual) : null,
    topics: item.topics,
    score: item.score.toNumber(),
    confidence: item.confidence.toNumber(),
    sensitivity: item.sensitivity,
    status: item.status,
    validFrom: item.validFrom.toISOString(),
    expiresAt: item.expiresAt?.toISOString() ?? null,
    evergreen: item.evergreen,
    sourceClaims: item.sourceClaims as EditorialCandidate["sourceClaims"],
  };
}

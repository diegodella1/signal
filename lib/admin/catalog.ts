import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ServiceError } from "@/lib/api/errors";
import { listAudit } from "@/lib/admin/audit";
import { rebuildGlobalBroadcast } from "@/lib/broadcast/planner";
import { getPrisma } from "@/lib/db/client";
import { mapEditorial, mapTrack, mapVisual } from "@/lib/db/mappers";
import { demoCulture, demoNews, demoTracks, demoVisuals } from "@/lib/demo/fixtures";
import { demoFeatureFlags } from "@/lib/demo/runtime";
import type { EditorialCandidate, Track, VisualAsset } from "@/lib/domain/types";
import type { AdminEditorialItem } from "@/lib/news/types";
import { isDemoMode } from "@/lib/env";
import { assertEditorialCanPublish } from "@/lib/editorial/publication";
import type { ImportedTrack, ImportedVisual } from "@/lib/providers/types";
import { canActivateTrack, canDisplayVisual } from "@/lib/rights/gates";
import { visualImageIsAvailable } from "@/lib/visuals/delivery";
import { enrichVisualTags } from "@/lib/visuals/enrich-tags";
import { getStationSettings } from "@/lib/station/settings";

type TrackPatch = Partial<Pick<Track, "active" | "curatorRating" | "tags" | "energy" | "brightness" | "bpm">>;
type VisualPatch = Partial<Pick<VisualAsset, "safeForDisplay" | "tags" | "moodTags" | "brightness" | "visualEnergy" | "density">>;
type EditorialPatch = Partial<Pick<EditorialCandidate, "title" | "dek" | "radioScript" | "webBodyMd" | "score" | "confidence" | "expiresAt">>;

type DemoCatalog = {
  tracks: Track[];
  visuals: VisualAsset[];
  editorial: EditorialCandidate[];
  schedule: string[];
  flags: Record<string, boolean>;
};

declare global {
  var __signalDemoCatalog: DemoCatalog | undefined;
}

const clone = <T>(value: T): T => structuredClone(value);
const demoCatalog =
  globalThis.__signalDemoCatalog ??
  ({
    tracks: clone(demoTracks),
    visuals: clone(demoVisuals),
    editorial: clone([...demoNews, ...demoCulture]),
    schedule: demoTracks.map((track) => track.id),
    flags: demoFeatureFlags,
  } satisfies DemoCatalog);
if (process.env.NODE_ENV !== "production") globalThis.__signalDemoCatalog = demoCatalog;

export async function adminDashboard() {
  if (isDemoMode()) {
    return {
      mode: "demo",
      counts: {
        tracks: demoCatalog.tracks.length,
        activeTracks: demoCatalog.tracks.filter((item) => item.active).length,
        visuals: demoCatalog.visuals.length,
        safeVisuals: demoCatalog.visuals.filter((item) => item.safeForDisplay).length,
        editorial: demoCatalog.editorial.length,
        publishedEditorial: demoCatalog.editorial.filter((item) => item.status === "PUBLISHED").length,
      },
      flags: demoCatalog.flags,
      settings: await getStationSettings(),
      jobs: [],
      audit: await listAudit(12),
    };
  }
  const prisma = getPrisma();
  const [tracks, activeTracks, visuals, safeVisuals, editorial, publishedEditorial, newsFeeds, activeNewsFeeds, flags, jobs, audit, settings] =
    await Promise.all([
      prisma.track.count(),
      prisma.track.count({ where: { active: true } }),
      prisma.visualAsset.count(),
      prisma.visualAsset.count({ where: { safeForDisplay: true } }),
      prisma.editorialItem.count(),
      prisma.editorialItem.count({ where: { status: "PUBLISHED" } }),
      prisma.newsFeed.count(),
      prisma.newsFeed.count({ where: { active: true } }),
      prisma.featureFlag.findMany({ orderBy: { key: "asc" } }),
      prisma.jobRun.findMany({ orderBy: { startedAt: "desc" }, take: 12 }),
      listAudit(12),
      getStationSettings(),
    ]);
  return {
    mode: "production",
    counts: { tracks, activeTracks, visuals, safeVisuals, editorial, publishedEditorial, newsFeeds, activeNewsFeeds },
    flags: Object.fromEntries(flags.map((flag) => [flag.key, flag.enabled])),
    settings,
    jobs: jobs.map((job) => ({ ...job, startedAt: job.startedAt.toISOString(), finishedAt: job.finishedAt?.toISOString() ?? null })),
    audit,
  };
}

export async function listAdminTracks(search = "") {
  if (isDemoMode()) {
    const term = search.toLowerCase();
    return demoCatalog.tracks.filter((item) => `${item.title} ${item.artistName}`.toLowerCase().includes(term));
  }
  const rows = await getPrisma().track.findMany({
    where: search
      ? { OR: [{ title: { contains: search, mode: "insensitive" } }, { artistName: { contains: search, mode: "insensitive" } }] }
      : undefined,
    orderBy: [{ active: "desc" }, { curatorRating: "desc" }, { artistName: "asc" }],
    take: 500,
  });
  return rows.map(mapTrack);
}

export async function updateAdminTrack(id: string, patch: TrackPatch) {
  if (isDemoMode()) {
    const index = demoCatalog.tracks.findIndex((item) => item.id === id);
    if (index < 0) throw new ServiceError("TRACK_NOT_FOUND", "Track not found.", 404);
    demoCatalog.tracks[index] = { ...demoCatalog.tracks[index]!, ...patch };
    return demoCatalog.tracks[index]!;
  }
  try {
    const prisma = getPrisma();
    if (patch.active) {
      const existing = await prisma.track.findUnique({ where: { id } });
      if (!existing) throw new ServiceError("TRACK_NOT_FOUND", "Track not found.", 404);
      const rights = canActivateTrack({ ...mapTrack(existing), ...patch });
      if (!rights.allowed) throw new ServiceError("RIGHTS_NOT_CLEARED", `Track cannot go on air: ${rights.reason}.`, 409);
    }
    const row = await prisma.track.update({ where: { id }, data: patch });
    if (patch.active === false) {
      await prisma.stationSchedule.deleteMany({ where: { trackId: id, startsAt: { gt: new Date() }, locked: false } });
    }
    return mapTrack(row);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new ServiceError("TRACK_NOT_FOUND", "Track not found.", 404);
    }
    throw error;
  }
}

export async function listAdminVisuals(search = "") {
  if (isDemoMode()) {
    const term = search.toLowerCase();
    return demoCatalog.visuals.filter((item) => `${item.title} ${item.creator ?? ""}`.toLowerCase().includes(term));
  }
  const rows = await getPrisma().visualAsset.findMany({
    where: search
      ? { OR: [{ title: { contains: search, mode: "insensitive" } }, { creator: { contains: search, mode: "insensitive" } }] }
      : undefined,
    orderBy: [{ safeForDisplay: "asc" }, { createdAt: "desc" }],
    take: 500,
  });
  return rows.map(mapVisual);
}

export async function getAdminVisual(id: string) {
  if (isDemoMode()) {
    const visual = demoCatalog.visuals.find((item) => item.id === id);
    if (!visual) throw new ServiceError("VISUAL_NOT_FOUND", "Visual not found.", 404);
    return visual;
  }
  const row = await getPrisma().visualAsset.findUnique({ where: { id } });
  if (!row) throw new ServiceError("VISUAL_NOT_FOUND", "Visual not found.", 404);
  return mapVisual(row);
}

export async function updateAdminVisual(id: string, patch: VisualPatch) {
  if (isDemoMode()) {
    const index = demoCatalog.visuals.findIndex((item) => item.id === id);
    if (index < 0) throw new ServiceError("VISUAL_NOT_FOUND", "Visual not found.", 404);
    const previous = demoCatalog.visuals[index]!;
    if (patch.safeForDisplay) {
      if (!(await visualImageIsAvailable(previous))) throw new ServiceError("VISUAL_UNAVAILABLE", "Visual cannot be approved because its image source is unavailable.", 409, true);
      const rights = canDisplayVisual({ ...previous, ...patch, safeForDisplay: true });
      if (!rights.allowed) throw new ServiceError("RIGHTS_NOT_CLEARED", `Visual cannot be approved: ${rights.reason}.`, 409);
    }
    demoCatalog.visuals[index] = { ...previous, ...patch, reviewedAt: new Date().toISOString() };
    return demoCatalog.visuals[index]!;
  }
  const prisma = getPrisma();
  const existing = await prisma.visualAsset.findUnique({ where: { id } });
  if (!existing) throw new ServiceError("VISUAL_NOT_FOUND", "Visual not found.", 404);
  if (patch.safeForDisplay) {
    if (!(await visualImageIsAvailable(mapVisual(existing)))) throw new ServiceError("VISUAL_UNAVAILABLE", "Visual cannot be approved because its image source is unavailable.", 409, true);
    const rights = canDisplayVisual({ ...mapVisual(existing), ...patch, safeForDisplay: true });
    if (!rights.allowed) throw new ServiceError("RIGHTS_NOT_CLEARED", `Visual cannot be approved: ${rights.reason}.`, 409);
  }
  const row = await prisma.visualAsset.update({
    where: { id },
    data: { ...patch, reviewedAt: new Date() },
  });
  return mapVisual(row);
}

export async function listAdminEditorial() {
  if (isDemoMode()) return demoCatalog.editorial.map((item): AdminEditorialItem => ({
    ...item,
    sources: (item.sourceUrls ?? []).map((url, index) => ({
      id: `${item.id}-${index}`,
      publisher: "SIGNAL fixture",
      title: item.title,
      url,
      publishedAt: null,
      retrievedAt: item.validFrom,
    })),
    automationDecision: { profileFit: null, profileReason: null },
  }));
  const rows = await getPrisma().editorialItem.findMany({
    include: {
      primaryVisual: true,
      audioAssets: { orderBy: { createdAt: "desc" }, take: 1 },
      sources: { include: { sourceDocument: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 250,
  });
  return rows.map((row): AdminEditorialItem => {
    const components = row.scoreComponents && typeof row.scoreComponents === "object" && !Array.isArray(row.scoreComponents)
      ? row.scoreComponents as Record<string, unknown>
      : {};
    const profile = components.editorialProfile && typeof components.editorialProfile === "object" && !Array.isArray(components.editorialProfile)
      ? components.editorialProfile as Record<string, unknown>
      : {};
    return {
      ...mapEditorial(row),
      sources: row.sources.map(({ sourceDocument }) => ({
        id: sourceDocument.id,
        publisher: sourceDocument.publisher,
        title: sourceDocument.title,
        url: sourceDocument.canonicalUrl,
        publishedAt: sourceDocument.publishedAt?.toISOString() ?? null,
        retrievedAt: sourceDocument.retrievedAt.toISOString(),
      })),
      automationDecision: {
        profileFit: typeof profile.fit === "boolean" ? profile.fit : null,
        profileReason: typeof profile.reason === "string" ? profile.reason : null,
      },
    };
  });
}

export async function updateAdminEditorial(id: string, patch: EditorialPatch) {
  if (isDemoMode()) {
    const index = demoCatalog.editorial.findIndex((item) => item.id === id);
    if (index < 0) throw new ServiceError("EDITORIAL_NOT_FOUND", "Editorial item not found.", 404);
    demoCatalog.editorial[index] = { ...demoCatalog.editorial[index]!, ...patch };
    return demoCatalog.editorial[index]!;
  }
  try {
    const row = await getPrisma().editorialItem.update({
      where: { id },
      data: { ...patch, expiresAt: patch.expiresAt === undefined ? undefined : patch.expiresAt ? new Date(patch.expiresAt) : null },
      include: { primaryVisual: true, audioAssets: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    return mapEditorial(row);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new ServiceError("EDITORIAL_NOT_FOUND", "Editorial item not found.", 404);
    }
    throw error;
  }
}

export async function transitionEditorial(id: string, action: "verify" | "approve" | "reject" | "generate_tts" | "publish") {
  const status = action === "verify" ? "REVIEW" : action === "approve" ? "APPROVED" : action === "reject" ? "REJECTED" : undefined;
  if (isDemoMode()) {
    const item = demoCatalog.editorial.find((candidate) => candidate.id === id);
    if (!item) throw new ServiceError("EDITORIAL_NOT_FOUND", "Editorial item not found.", 404);
    if (action === "publish" && !item.audioUrl) throw new ServiceError("AUDIO_REQUIRED", "Generate speech before publishing.", 409);
    if (action === "generate_tts" && item.status !== "APPROVED") throw new ServiceError("INVALID_EDITORIAL_STATE", "Approve the item before generating speech.", 409);
    if (action === "publish" && item.status !== "APPROVED" && item.status !== "PUBLISHED") throw new ServiceError("INVALID_EDITORIAL_STATE", "Approve the item before publishing.", 409);
    if (action === "publish" && item.confidence < 0.85) throw new ServiceError("CONFIDENCE_TOO_LOW", "Confidence must be at least 85% to publish.", 409);
    item.status = action === "publish" ? "PUBLISHED" : action === "generate_tts" ? item.status : status!;
    return item;
  }
  const prisma = getPrisma();
  const item = await prisma.editorialItem.findUnique({ where: { id }, include: { primaryVisual: true, audioAssets: { orderBy: { createdAt: "desc" }, take: 1 }, sources: { include: { sourceDocument: true } } } });
  if (!item) throw new ServiceError("EDITORIAL_NOT_FOUND", "Editorial item not found.", 404);
  const allowedStates: Record<typeof action, string[]> = {
    verify: ["DRAFT", "REJECTED", "TTS_FAILED"],
    approve: ["REVIEW", "TTS_FAILED"],
    reject: ["DRAFT", "REVIEW", "APPROVED", "PUBLISHED", "TTS_FAILED"],
    generate_tts: ["APPROVED"],
    publish: ["APPROVED", "PUBLISHED"],
  };
  if (!allowedStates[action].includes(item.status)) {
    throw new ServiceError("INVALID_EDITORIAL_STATE", `Cannot ${action.replace("_", " ")} an item in ${item.status}.`, 409);
  }
  if (action === "generate_tts") return mapEditorial(item);
  if (action === "publish") {
    assertEditorialCanPublish({
      audioAssetCount: item.audioAssets.length,
      confidence: item.confidence.toNumber(),
      sensitivity: item.sensitivity,
      sourceClaims: item.sourceClaims,
      sourceUrls: item.sources.map(({ sourceDocument }) => sourceDocument.canonicalUrl),
      sourcePublishers: item.sources.map(({ sourceDocument }) => sourceDocument.publisher),
    });
  }
  const row = await prisma.editorialItem.update({
    where: { id },
    data: {
      status: action === "publish" ? "PUBLISHED" : status,
      reviewedAt: action === "approve" || action === "publish" ? new Date() : undefined,
      reviewedBy: action === "approve" || action === "publish" ? "owner" : undefined,
      publishedAt: action === "publish" ? new Date() : undefined,
    },
    include: { primaryVisual: true, audioAssets: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  return mapEditorial(row);
}

export async function listAdminSchedule() {
  if (isDemoMode()) {
    let cursor = new Date();
    return demoCatalog.schedule.map((id) => {
      const track = demoCatalog.tracks.find((candidate) => candidate.id === id)!;
      const startsAt = cursor;
      cursor = new Date(cursor.getTime() + track.durationSec * 1_000);
      return { id: `demo-${id}`, startsAt: startsAt.toISOString(), endsAt: cursor.toISOString(), revision: 1, track };
    });
  }
  const rows = await getPrisma().stationSchedule.findMany({
    where: { endsAt: { gt: new Date() } },
    include: { track: true },
    orderBy: { startsAt: "asc" },
    take: 500,
  });
  return rows.map((row) => ({
    id: row.id,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    revision: Number(row.revision),
    track: mapTrack(row.track),
  }));
}

export async function replaceAdminSchedule(trackIds: string[]) {
  if (new Set(trackIds).size !== trackIds.length) throw new ServiceError("DUPLICATE_TRACK", "Schedule cannot contain duplicate tracks.", 400);
  if (isDemoMode()) {
    const active = new Set(demoCatalog.tracks.filter((track) => track.active).map((track) => track.id));
    if (trackIds.some((id) => !active.has(id))) throw new ServiceError("INACTIVE_TRACK", "Schedule contains an inactive track.", 409);
    demoCatalog.schedule = [...trackIds];
    return listAdminSchedule();
  }
  const prisma = getPrisma();
  const tracks = await prisma.track.findMany({ where: { id: { in: trackIds }, active: true } });
  if (tracks.length !== trackIds.length) throw new ServiceError("INACTIVE_TRACK", "Schedule contains a missing or inactive track.", 409);
  const byId = new Map(tracks.map((track) => [track.id, track]));
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('signal_schedule'))`;
    const max = await tx.stationSchedule.aggregate({ _max: { revision: true } });
    const revision = (max._max.revision ?? 0n) + 1n;
    const now = new Date();
    const currentBroadcast = await tx.broadcastSegment.findFirst({
      where: { startsAt: { lte: now }, endsAt: { gt: now } },
      include: { stationSchedule: true },
      orderBy: { startsAt: "desc" },
    });
    const lastScheduledBroadcast = currentBroadcast?.stationSchedule
      ? currentBroadcast
      : await tx.broadcastSegment.findFirst({
          where: { kind: "MUSIC", stationScheduleId: { not: null }, startsAt: { lt: currentBroadcast?.endsAt ?? now } },
          include: { stationSchedule: true },
          orderBy: { startsAt: "desc" },
        });
    const legacyCurrent = currentBroadcast
      ? null
      : await tx.stationSchedule.findFirst({
          where: { startsAt: { lte: now }, endsAt: { gt: now } },
          orderBy: { startsAt: "desc" },
        });
    const safeBoundary = currentBroadcast?.endsAt ?? legacyCurrent?.endsAt ?? new Date(now.getTime() + 2_000);
    await tx.broadcastSegment.deleteMany({
      where: currentBroadcast ? { startsAt: { gte: safeBoundary } } : { endsAt: { gt: now } },
    });
    await tx.stationSchedule.deleteMany({
      where: {
        startsAt: lastScheduledBroadcast?.stationSchedule
          ? { gt: lastScheduledBroadcast.stationSchedule.startsAt }
          : { gte: safeBoundary },
        locked: false,
      },
    });
    let cursor = safeBoundary;
    const data = trackIds.map((id) => {
      const track = byId.get(id)!;
      const startsAt = cursor;
      cursor = new Date(cursor.getTime() + track.durationSec * 1_000);
      return { trackId: id, startsAt, endsAt: cursor, revision };
    });
    await tx.stationSchedule.createMany({ data });
    const broadcast = await rebuildGlobalBroadcast(tx, now, false);
    return { revision: Number(revision), count: data.length, broadcastPlanned: broadcast.planned };
  });
}

export async function updateFeatureFlag(key: "news" | "culture" | "analytics", enabled: boolean) {
  if (isDemoMode()) {
    demoFeatureFlags[key] = enabled;
    return { key, enabled };
  }
  return getPrisma().featureFlag.upsert({ where: { key }, create: { key, enabled }, update: { enabled } });
}

export async function importTracks(tracks: ImportedTrack[], activate = false) {
  if (isDemoMode()) throw new ServiceError("DATABASE_REQUIRED", "Provider imports require the production database.", 409);
  const prisma = getPrisma();
  let imported = 0;
  for (const track of tracks) {
    await prisma.track.upsert({
      where: { providerId: track.providerId },
      create: { ...track, active: activate, metadata: track.metadata as Prisma.InputJsonValue },
      update: {
        title: track.title, artistId: track.artistId, artistName: track.artistName, albumId: track.albumId,
        albumName: track.albumName, durationSec: track.durationSec, streamUrl: track.streamUrl, artworkUrl: track.artworkUrl,
        sourceUrl: track.sourceUrl, licenseUrl: track.licenseUrl, licenseCode: track.licenseCode, creditLine: track.creditLine,
        tags: track.tags, popularity: track.popularity, rightsCheckedAt: track.rightsCheckedAt, metadata: track.metadata as Prisma.InputJsonValue,
      },
    });
    imported += 1;
  }
  return { imported, active: activate };
}

export async function importVisualAssets(assets: ImportedVisual[]) {
  if (isDemoMode()) throw new ServiceError("DATABASE_REQUIRED", "Provider imports require the production database.", 409);
  const prisma = getPrisma();
  let imported = 0;
  for (const asset of assets) {
    const data = {
      provider: asset.provider, providerId: asset.providerId, sourceUrl: asset.sourceUrl, imageUrl: asset.imageUrl,
      thumbnailUrl: asset.thumbnailUrl, title: asset.title, creator: asset.creator, dateLabel: asset.dateLabel,
      medium: asset.medium, department: asset.department, description: asset.description, rightsStatus: asset.rightsStatus,
      licenseUrl: asset.licenseUrl, creditLine: asset.creditLine, rightsNotes: asset.rightsNotes, width: asset.width, height: asset.height,
      tags: enrichVisualTags(asset), safeForDisplay: false, metadata: asset.metadata as Prisma.InputJsonValue,
    };
    await prisma.visualAsset.upsert({ where: { provider_providerId: { provider: asset.provider, providerId: asset.providerId } }, create: data, update: { ...data, safeForDisplay: undefined } });
    imported += 1;
  }
  return { imported };
}

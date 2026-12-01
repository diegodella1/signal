import "server-only";
import { Prisma, type Session as DbSession } from "@/generated/prisma/client";
import type {
  BoundaryDecision,
  EditorialCandidate,
  SessionSnapshot,
  StationState,
} from "@/lib/domain/types";
import { ServiceError } from "@/lib/api/errors";
import { getPrisma } from "@/lib/db/client";
import { mapEditorial, mapTrack, mapVisual } from "@/lib/db/mappers";
import { demoCulture, demoTracks, demoVisuals, getDemoSignal } from "@/lib/demo/fixtures";
import {
  demoStationStore,
  getDemoStationState,
  type BoundaryEventInput,
} from "@/lib/demo/station-store";
import { getEnv, isDemoMode } from "@/lib/env";
import { decideBoundary } from "@/lib/scheduler/decide-boundary";
import { selectNewsHeadlines } from "@/lib/news/headlines";
import { getStationNewsMode } from "@/lib/station/settings";
import { chooseVisualSequence } from "@/lib/visuals/matcher";

const sessionExpiry = (date: Date) => new Date(date.getTime() + 24 * 60 * 60 * 1_000);
const plainJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const broadcastInclude = {
  track: true,
  editorialItem: { include: { primaryVisual: true, audioAssets: { orderBy: { createdAt: "desc" as const }, take: 1 } } },
} satisfies Prisma.BroadcastSegmentInclude;
type DbBroadcastSegment = Prisma.BroadcastSegmentGetPayload<{ include: typeof broadcastInclude }>;

function degradedDemoState(now: Date): StationState {
  return { ...getDemoStationState(now), newsHeadlines: [], stationStatus: "DEGRADED" };
}

export async function getStationState(now = new Date()): Promise<StationState> {
  if (isDemoMode()) return getDemoStationState(now);
  try {
    const prisma = getPrisma();
    const current = await prisma.broadcastSegment.findFirst({
      where: { startsAt: { lte: now }, endsAt: { gt: now } },
      include: broadcastInclude,
      orderBy: { startsAt: "desc" },
    });
    if (!current) return degradedDemoState(now);
    const headlineCutoff = new Date(now.getTime() - 72 * 60 * 60 * 1_000);
    const [next, flags, headlineDocuments] = await Promise.all([
      prisma.broadcastSegment.findFirst({
        where: { startsAt: { gte: current.endsAt } },
        include: broadcastInclude,
        orderBy: { startsAt: "asc" },
      }),
      prisma.featureFlag.findMany(),
      prisma.sourceDocument.findMany({
        where: {
          sourceType: "RSS",
          OR: [
            { publishedAt: { gte: headlineCutoff } },
            { publishedAt: null, retrievedAt: { gte: headlineCutoff } },
          ],
        },
        select: { id: true, title: true, publisher: true, publishedAt: true, retrievedAt: true },
        orderBy: [{ publishedAt: "desc" }, { retrievedAt: "desc" }],
        take: 48,
      }),
    ]);
    const plannedVisualIds = [...new Set([...current.visualIds, ...(next?.visualIds ?? [])])];
    const dbVisuals = plannedVisualIds.length > 0
      ? await prisma.visualAsset.findMany({
          where: { id: { in: plannedVisualIds }, safeForDisplay: true, rightsStatus: { not: "UNKNOWN" } },
        })
      : [];
    const visualMap = new Map(dbVisuals.map((visual) => [visual.id, mapVisual(visual)]));
    const mapSegment = (segment: DbBroadcastSegment, offsetSec: number): StationState["current"] => {
      const plannedVisuals = segment.visualIds.flatMap((id) => {
        const visual = visualMap.get(id);
        return visual ? [visual] : [];
      });
      const timing = {
        segmentId: segment.id,
        startsAt: segment.startsAt.toISOString(),
        endsAt: segment.endsAt.toISOString(),
        offsetSec,
      };
      if (segment.kind === "MUSIC" && segment.track) {
        return {
          ...timing,
          type: "music",
          track: mapTrack(segment.track),
          visuals: plannedVisuals.length > 0 ? plannedVisuals : [demoVisuals[Number(segment.sequence % BigInt(demoVisuals.length))]!],
        };
      }
      if (segment.kind === "EDITORIAL" && segment.editorialItem) {
        const item = mapEditorial(segment.editorialItem);
        return {
          ...timing,
          type: "editorial",
          item,
          visuals: plannedVisuals.length > 0 ? plannedVisuals : item.visual ? [item.visual] : [demoVisuals[Number(segment.sequence % BigInt(demoVisuals.length))]!],
        };
      }
      throw new Error(`Invalid broadcast segment ${segment.id}.`);
    };
    const flag = (key: string, fallback: boolean) => flags.find((item) => item.key === key)?.enabled ?? fallback;
    return {
      serverUtc: now.toISOString(),
      scheduleRevision: Number(current.sequence),
      current: mapSegment(current, Math.max(0, (now.getTime() - current.startsAt.getTime()) / 1_000)),
      next: next ? mapSegment(next, 0) : null,
      newsHeadlines: selectNewsHeadlines(headlineDocuments, { now }),
      stationStatus: current.track?.provider === "SIGNAL_DEMO" ? "DEMO" : "LIVE",
      featureFlags: {
        news: flag("news", true),
        culture: flag("culture", true),
        captions: true,
        analytics: flag("analytics", false),
      },
    };
  } catch (error) {
    console.error(JSON.stringify({ level: "error", code: "STATION_STATE_FALLBACK", error: String(error) }));
    return degradedDemoState(now);
  }
}

export async function createSession() {
  const newsMode = await getStationNewsMode();
  if (isDemoMode()) {
    const session = demoStationStore.createSession(newsMode);
    return { sessionId: session.id, expiresAt: sessionExpiry(new Date(session.startedAt)).toISOString(), queueRevision: 0 };
  }
  const session = await getPrisma().session.create({ data: { newsMode } });
  return {
    sessionId: session.id,
    expiresAt: sessionExpiry(session.lastSeenAt).toISOString(),
    queueRevision: Number(session.queueRevision),
  };
}

function historyToSnapshot(
  session: DbSession,
  history: Array<{
    eventType: string;
    objectId: string | null;
    providerObjectId: string | null;
    topicKeys: string[];
    occurredAt: Date;
    durationSec: number | null;
    metadata: unknown;
  }>,
): SessionSnapshot {
  return {
    id: session.id,
    newsMode: session.newsMode,
    startedAt: session.startedAt.toISOString(),
    lastNewsAt: session.lastNewsAt?.toISOString() ?? null,
    lastCultureAt: session.lastCultureAt?.toISOString() ?? null,
    lastEditorialKind: session.lastEditorialKind,
    queueRevision: Number(session.queueRevision),
    recentEvents: history.map((event) => {
      const metadata = (event.metadata ?? {}) as Record<string, unknown>;
      return {
        type: event.eventType as SessionSnapshot["recentEvents"][number]["type"],
        objectId: event.objectId ?? undefined,
        providerObjectId: event.providerObjectId ?? undefined,
        artistId: typeof metadata.artistId === "string" ? metadata.artistId : undefined,
        albumId: typeof metadata.albumId === "string" ? metadata.albumId : undefined,
        creator: typeof metadata.creator === "string" ? metadata.creator : undefined,
        provider:
          metadata.provider === "MET" || metadata.provider === "AIC" || metadata.provider === "NASA"
            ? metadata.provider
            : undefined,
        topicKeys: event.topicKeys,
        occurredAt: event.occurredAt.toISOString(),
        durationSec: event.durationSec ?? undefined,
      };
    }),
  };
}

async function dbBoundary(sessionId: string, input: BoundaryEventInput): Promise<BoundaryDecision> {
  const prisma = getPrisma();
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${sessionId}))`;
      const prior = await tx.boundaryDecision.findUnique({
        where: { sessionId_boundaryEventId: { sessionId, boundaryEventId: input.boundaryEventId } },
      });
      if (prior) return prior.response as unknown as BoundaryDecision;

      const session = await tx.session.findUnique({ where: { id: sessionId } });
      if (!session) throw new ServiceError("SESSION_NOT_FOUND", "Session has expired or does not exist.", 404);
      if (session.lastSeenAt < new Date(Date.now() - 24 * 60 * 60 * 1_000)) {
        await tx.session.delete({ where: { id: sessionId } });
        throw new ServiceError("SESSION_NOT_FOUND", "Session has expired or does not exist.", 404);
      }
      if (Number(session.queueRevision) !== input.queueRevision) {
        throw new ServiceError("QUEUE_STALE", "Player queue is stale; refresh station state.", 409, true);
      }

      const finishedTrack =
        input.kind === "track_ended" ? await tx.track.findUnique({ where: { id: input.finishedObjectId } }) : null;
      const finishedEditorial =
        input.kind === "editorial_ended" ? await tx.editorialItem.findUnique({ where: { id: input.finishedObjectId } }) : null;
      await tx.sessionHistory.create({
        data: {
          sessionId,
          eventId: input.boundaryEventId,
          eventType: input.kind === "track_ended" ? "TRACK" : "EDITORIAL",
          objectId: input.finishedObjectId,
          providerObjectId: finishedTrack?.providerId,
          topicKeys: finishedEditorial?.topics ?? [],
          occurredAt: new Date(input.finishedAt),
          durationSec: input.finishedDurationSec ?? finishedTrack?.durationSec,
          metadata: finishedTrack
            ? { artistId: finishedTrack.artistId, albumId: finishedTrack.albumId }
            : finishedEditorial
              ? { kind: finishedEditorial.kind, franchise: finishedEditorial.franchise }
              : {},
        },
      });

      const [historyDesc, dbTracks, dbEditorial, dbVisuals, flags, scheduledCandidates] = await Promise.all([
        tx.sessionHistory.findMany({ where: { sessionId }, orderBy: { occurredAt: "desc" }, take: 250 }),
        tx.track.findMany({ where: { active: true }, take: 500 }),
        tx.editorialItem.findMany({
          where: { status: "PUBLISHED", validFrom: { lte: new Date() }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
          include: { primaryVisual: true, audioAssets: { orderBy: { createdAt: "desc" }, take: 1 } },
          take: 100,
        }),
        tx.visualAsset.findMany({ where: { safeForDisplay: true, rightsStatus: { not: "UNKNOWN" } }, take: 100 }),
        tx.featureFlag.findMany({ where: { key: { in: ["news", "culture"] } } }),
        tx.stationSchedule.findMany({
          where: { endsAt: { gt: new Date() }, track: { active: true } },
          include: { track: true },
          orderBy: { startsAt: "asc" },
          take: 5,
        }),
      ]);
      if (dbTracks.length === 0) throw new ServiceError("NO_ACTIVE_TRACKS", "No active music is available.", 503, true);

      const snapshot = historyToSnapshot(session, [...historyDesc].reverse());
      const lastTrackId = [...snapshot.recentEvents].reverse().find((event) => event.type === "TRACK")?.objectId;
      const scheduledNext = scheduledCandidates.find((row) => row.trackId !== lastTrackId && row.trackId !== input.finishedObjectId);
      const enabled = (key: string) => flags.find((flag) => flag.key === key)?.enabled ?? true;
      const editorials = dbEditorial.map(mapEditorial).filter((item) => item.audioUrl);
      const decision = decideBoundary({
        session: snapshot,
        now: new Date(),
        boundaryKind: input.kind,
        finishedTrackDurationSec: input.finishedDurationSec ?? finishedTrack?.durationSec ?? 180,
        tracks: dbTracks.map(mapTrack),
        news: enabled("news") ? editorials.filter((item) => item.kind === "NEWS") : [],
        culture: enabled("culture") ? editorials.filter((item) => item.kind === "CULTURE") : [],
        preferredTrack: scheduledNext ? mapTrack(scheduledNext.track) : undefined,
      });

      if (decision.type === "music" && dbVisuals.length > 0) {
        try {
          const visualHistory = snapshot.recentEvents
            .filter((event) => event.type === "VISUAL" && event.objectId && event.provider)
            .map((event) => ({ visualId: event.objectId!, creator: event.creator, provider: event.provider!, occurredAt: event.occurredAt }));
          decision.visuals = chooseVisualSequence({
            track: decision.track,
            visuals: dbVisuals.map(mapVisual),
            history: visualHistory,
            count: Math.ceil(decision.track.durationSec / 35),
          });
        } catch {
          decision.visuals = [];
        }
      }
      if (decision.type === "music" && !decision.visuals?.length) {
        decision.visuals = chooseVisualSequence({
          track: decision.track,
          visuals: demoVisuals,
          history: [],
          count: Math.ceil(decision.track.durationSec / 35),
        });
      }

      const selectedVisuals = decision.type === "music" ? decision.visuals ?? [] : decision.visual ? [decision.visual] : [];
      for (const [index, selectedVisual] of selectedVisuals.entries()) {
        if (selectedVisual.provider === "SIGNAL") continue;
        await tx.sessionHistory.create({
          data: {
            sessionId,
            eventId: crypto.randomUUID(),
            eventType: "VISUAL",
            objectId: selectedVisual.id,
            providerObjectId: selectedVisual.providerId,
            topicKeys: [],
            occurredAt: new Date(Date.now() + index * 35_000),
            metadata: { creator: selectedVisual.creator, provider: selectedVisual.provider, planned: true },
          },
        });
      }

      await tx.session.update({
        where: { id: sessionId },
        data: {
          queueRevision: BigInt(decision.queueRevision),
          lastSeenAt: new Date(),
          lastNewsAt: decision.type === "editorial" && decision.item.kind === "NEWS" ? new Date() : undefined,
          lastCultureAt: decision.type === "editorial" && decision.item.kind === "CULTURE" ? new Date() : undefined,
          lastEditorialKind: decision.type === "editorial" ? decision.item.kind : undefined,
        },
      });
      await tx.boundaryDecision.create({
        data: {
          sessionId,
          boundaryEventId: input.boundaryEventId,
          response: plainJson(decision) as Prisma.InputJsonValue,
        },
      });
      return plainJson(decision);
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5_000, timeout: 10_000 },
  );
}

export async function processBoundary(sessionId: string, input: BoundaryEventInput) {
  if (isDemoMode()) {
    try {
      return demoStationStore.boundary(sessionId, input);
    } catch (error) {
      if (error instanceof Error && error.message === "SESSION_NOT_FOUND") {
        throw new ServiceError("SESSION_NOT_FOUND", "Session has expired or does not exist.", 404);
      }
      if (error instanceof Error && error.message === "QUEUE_STALE") {
        throw new ServiceError("QUEUE_STALE", "Player queue is stale; refresh station state.", 409, true);
      }
      throw error;
    }
  }
  try {
    return await dbBoundary(sessionId, input);
  } catch (error) {
    if (error instanceof ServiceError) throw error;
    console.error(JSON.stringify({ level: "error", code: "BOUNDARY_DB_FAILURE", sessionId, error: String(error) }));
    const fallbackTrack = demoTracks[input.queueRevision % demoTracks.length]!;
    return {
      type: "music" as const,
      track: fallbackTrack,
      visuals: [demoVisuals[input.queueRevision % demoVisuals.length]!],
      queueRevision: input.queueRevision + 1,
    };
  }
}

export async function getSignal(slug: string): Promise<EditorialCandidate | null> {
  if (isDemoMode()) return getDemoSignal(slug) ?? null;
  const item = await getPrisma().editorialItem.findFirst({
    where: {
      slug,
      kind: "CULTURE",
      status: "PUBLISHED",
      validFrom: { lte: new Date() },
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    include: {
      primaryVisual: true,
      audioAssets: { orderBy: { createdAt: "desc" }, take: 1 },
      sources: { include: { sourceDocument: true } },
    },
  });
  if (!item) return null;
  return {
    ...mapEditorial(item),
    sourceUrls: item.sources.map((source) => source.sourceDocument.canonicalUrl),
  };
}

export async function getAttributions(input: { trackId?: string; visualId?: string; editorialId?: string }) {
  if (isDemoMode()) {
    const track = demoTracks.find((item) => item.id === input.trackId);
    const visual = demoVisuals.find((item) => item.id === input.visualId);
    const editorial = demoCulture.find((item) => item.id === input.editorialId);
    return {
      track: track && { creditLine: track.creditLine, sourceUrl: track.sourceUrl, licenseUrl: track.licenseUrl },
      visual: visual && { creditLine: visual.creditLine, sourceUrl: visual.sourceUrl, licenseUrl: visual.licenseUrl },
      editorial: editorial && { title: editorial.title, sourceUrls: editorial.sourceUrls ?? [] },
      voiceDisclosure: "Spoken editorial audio is generated with an AI voice.",
    };
  }
  const prisma = getPrisma();
  const [track, visual, editorial] = await Promise.all([
    input.trackId ? prisma.track.findUnique({ where: { id: input.trackId } }) : null,
    input.visualId ? prisma.visualAsset.findUnique({ where: { id: input.visualId } }) : null,
    input.editorialId
      ? prisma.editorialItem.findUnique({
          where: { id: input.editorialId },
          include: { sources: { include: { sourceDocument: true } } },
        })
      : null,
  ]);
  const fallbackTrack = track ? undefined : demoTracks.find((item) => item.id === input.trackId);
  const fallbackVisual = visual ? undefined : demoVisuals.find((item) => item.id === input.visualId);
  const fallbackEditorial = editorial ? undefined : demoCulture.find((item) => item.id === input.editorialId);
  return {
    track: track
      ? { creditLine: track.creditLine, sourceUrl: track.sourceUrl, licenseUrl: track.licenseUrl }
      : fallbackTrack && { creditLine: fallbackTrack.creditLine, sourceUrl: fallbackTrack.sourceUrl, licenseUrl: fallbackTrack.licenseUrl },
    visual: visual
      ? { creditLine: visual.creditLine, sourceUrl: visual.sourceUrl, licenseUrl: visual.licenseUrl }
      : fallbackVisual && { creditLine: fallbackVisual.creditLine, sourceUrl: fallbackVisual.sourceUrl, licenseUrl: fallbackVisual.licenseUrl },
    editorial: editorial
      ? { title: editorial.title, sourceUrls: editorial.sources.map((source) => source.sourceDocument.canonicalUrl) }
      : fallbackEditorial && { title: fallbackEditorial.title, sourceUrls: fallbackEditorial.sourceUrls ?? [] },
    voiceDisclosure: "Spoken editorial audio is generated with an AI voice.",
  };
}

export async function recordAnalytics(event: {
  sessionId?: string;
  name: string;
  objectId?: string;
  metadata: Record<string, string | number | boolean | null>;
  occurredAt: string;
}) {
  const env = getEnv();
  if (isDemoMode() || !env.NEXT_PUBLIC_ANALYTICS_ENABLED) return { accepted: false, reason: "DISABLED" };
  await getPrisma().analyticsEvent.create({
    data: {
      sessionId: event.sessionId,
      name: event.name,
      objectId: event.objectId,
      metadata: event.metadata,
      occurredAt: new Date(event.occurredAt),
    },
  });
  return { accepted: true };
}

import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { mapEditorial, mapTrack, mapVisual } from "@/lib/db/mappers";
import { planBroadcastTimeline, type BroadcastPlanHistorySegment } from "@/lib/broadcast/planner-core";

const broadcastHorizonMs = 90 * 60 * 1_000;
const historyWindowMs = 14 * 24 * 60 * 60 * 1_000;

export async function rebuildGlobalBroadcast(tx: Prisma.TransactionClient, now: Date, dryRun: boolean) {
  const current = await tx.broadcastSegment.findFirst({
    where: { startsAt: { lte: now }, endsAt: { gt: now } },
    include: { stationSchedule: true },
    orderBy: { startsAt: "desc" },
  });
  const startsAt = current?.endsAt ?? new Date(now.getTime() + 2_000);
  const deleteWhere = current ? { startsAt: { gte: startsAt } } : { endsAt: { gt: now } };
  const deleted = dryRun ? 0 : (await tx.broadcastSegment.deleteMany({ where: deleteWhere })).count;

  const historyRows = (await tx.broadcastSegment.findMany({
    where: current
      ? { startsAt: { gte: new Date(now.getTime() - historyWindowMs), lt: startsAt } }
      : { startsAt: { gte: new Date(now.getTime() - historyWindowMs) }, endsAt: { lte: now } },
    include: {
      track: true,
      editorialItem: { include: { primaryVisual: true, audioAssets: { orderBy: { createdAt: "desc" }, take: 1 } } },
      stationSchedule: true,
    },
    orderBy: { startsAt: "desc" },
    take: 250,
  })).reverse();
  const history = historyRows.flatMap<BroadcastPlanHistorySegment>((row) => {
    if (row.kind === "MUSIC" && row.track) {
      return [{ type: "music" as const, startsAt: row.startsAt, endsAt: row.endsAt, track: mapTrack(row.track), visualIds: row.visualIds }];
    }
    if (row.kind === "EDITORIAL" && row.editorialItem) {
      const item = mapEditorial(row.editorialItem);
      return item.audioUrl
        ? [{ type: "editorial" as const, startsAt: row.startsAt, endsAt: row.endsAt, item, visualIds: row.visualIds }]
        : [];
    }
    return [];
  });

  const lastScheduledStart = historyRows.findLast((row) => row.kind === "MUSIC" && row.stationSchedule)?.stationSchedule?.startsAt;
  const [scheduledRows, activeRows, editorialRows, visualRows, flags, config] = await Promise.all([
    tx.stationSchedule.findMany({
      where: lastScheduledStart ? { startsAt: { gt: lastScheduledStart } } : { endsAt: { gt: now } },
      include: { track: true },
      orderBy: { startsAt: "asc" },
      take: 200,
    }),
    tx.track.findMany({ where: { active: true }, take: 1_000 }),
    tx.editorialItem.findMany({
      where: {
        status: "PUBLISHED",
        validFrom: { lte: new Date(now.getTime() + broadcastHorizonMs) },
        OR: [{ expiresAt: null }, { expiresAt: { gt: startsAt } }],
      },
      include: { primaryVisual: true, audioAssets: { orderBy: { createdAt: "desc" }, take: 1 } },
      orderBy: [{ score: "desc" }, { publishedAt: "desc" }],
      take: 100,
    }),
    tx.visualAsset.findMany({ where: { safeForDisplay: true, rightsStatus: { not: "UNKNOWN" } }, orderBy: { createdAt: "desc" }, take: 100 }),
    tx.featureFlag.findMany({ where: { key: { in: ["news", "culture"] } } }),
    tx.stationConfig.findUnique({ where: { id: "global" }, select: { newsMode: true } }),
  ]);
  if (scheduledRows.length === 0 || activeRows.length === 0) {
    return { retained: current ? 1 : 0, deleted, planned: 0, reason: "NO_SCHEDULED_TRACKS" };
  }
  const enabled = (key: string) => flags.find((flag) => flag.key === key)?.enabled ?? true;
  const planned = planBroadcastTimeline({
    startsAt,
    horizonEndsAt: new Date(now.getTime() + broadcastHorizonMs),
    history,
    scheduledTracks: scheduledRows.map((row) => ({ stationScheduleId: row.id, track: mapTrack(row.track) })),
    activeTracks: activeRows.map(mapTrack),
    editorials: editorialRows.map(mapEditorial).filter((item) => item.audioUrl && item.durationSec > 0),
    visuals: visualRows.map(mapVisual),
    newsMode: config?.newsMode ?? "BALANCED",
    newsEnabled: enabled("news"),
    cultureEnabled: enabled("culture"),
  });
  if (!dryRun && planned.length > 0) {
    await tx.broadcastSegment.createMany({
      data: planned.map((segment) => ({
        kind: segment.type === "music" ? "MUSIC" : "EDITORIAL",
        trackId: segment.trackId,
        editorialItemId: segment.editorialItemId,
        stationScheduleId: segment.stationScheduleId,
        startsAt: segment.startsAt,
        endsAt: segment.endsAt,
        visualIds: segment.visualIds,
      })),
    });
  }
  return { retained: current ? 1 : 0, deleted, planned: planned.length, reason: null };
}

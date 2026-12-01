import type { EditorialCandidate, NewsMode, SessionEvent, SessionSnapshot, Track, VisualAsset } from "@/lib/domain/types";
import { decideBoundary } from "@/lib/scheduler/decide-boundary";
import { chooseVisualSequence, type VisualHistoryEntry } from "@/lib/visuals/matcher";

export type BroadcastPlanHistorySegment =
  | {
      type: "music";
      startsAt: Date;
      endsAt: Date;
      track: Track;
      visualIds: string[];
    }
  | {
      type: "editorial";
      startsAt: Date;
      endsAt: Date;
      item: EditorialCandidate;
      visualIds: string[];
    };

export type PlannedBroadcastSegment =
  | {
      type: "music";
      trackId: string;
      editorialItemId: null;
      stationScheduleId: string;
      startsAt: Date;
      endsAt: Date;
      visualIds: string[];
    }
  | {
      type: "editorial";
      trackId: null;
      editorialItemId: string;
      stationScheduleId: null;
      startsAt: Date;
      endsAt: Date;
      visualIds: string[];
    };

function snapshotFromHistory(history: BroadcastPlanHistorySegment[], newsMode: NewsMode): SessionSnapshot {
  const editorialHistory = history.filter((segment) => segment.type === "editorial");
  const lastNews = editorialHistory.findLast((segment) => segment.item.kind === "NEWS");
  const lastCulture = editorialHistory.findLast((segment) => segment.item.kind === "CULTURE");
  const lastEditorial = editorialHistory.at(-1);
  const recentEvents: SessionEvent[] = history.map((segment) => segment.type === "music"
    ? {
        type: "TRACK",
        objectId: segment.track.id,
        providerObjectId: segment.track.providerId,
        artistId: segment.track.artistId,
        albumId: segment.track.albumId,
        occurredAt: segment.endsAt.toISOString(),
        durationSec: segment.track.durationSec,
      }
    : {
        type: "EDITORIAL",
        objectId: segment.item.id,
        topicKeys: segment.item.topics,
        occurredAt: segment.endsAt.toISOString(),
        durationSec: segment.item.durationSec,
      });
  return {
    id: "global",
    newsMode,
    startedAt: history[0]?.startsAt.toISOString() ?? new Date(0).toISOString(),
    lastNewsAt: lastNews?.startsAt.toISOString() ?? null,
    lastCultureAt: lastCulture?.startsAt.toISOString() ?? null,
    lastEditorialKind: lastEditorial?.item.kind ?? null,
    recentEvents: recentEvents.slice(-250),
    queueRevision: history.length,
  };
}

function visualHistoryFromSegments(history: BroadcastPlanHistorySegment[], visualsById: Map<string, VisualAsset>): VisualHistoryEntry[] {
  return history.flatMap((segment) => segment.visualIds.flatMap((visualId, index) => {
    const visual = visualsById.get(visualId);
    return visual
      ? [{ visualId, creator: visual.creator, provider: visual.provider, occurredAt: new Date(segment.startsAt.getTime() + index * 35_000).toISOString() }]
      : [];
  }));
}

export function planBroadcastTimeline(input: {
  startsAt: Date;
  horizonEndsAt: Date;
  history: BroadcastPlanHistorySegment[];
  scheduledTracks: Array<{ stationScheduleId: string; track: Track }>;
  activeTracks: Track[];
  editorials: EditorialCandidate[];
  visuals: VisualAsset[];
  newsMode: NewsMode;
  newsEnabled: boolean;
  cultureEnabled: boolean;
  random?: () => number;
}): PlannedBroadcastSegment[] {
  const random = input.random ?? Math.random;
  const history = [...input.history];
  const planned: PlannedBroadcastSegment[] = [];
  const visualsById = new Map(input.visuals.map((visual) => [visual.id, visual]));
  const visualHistory = visualHistoryFromSegments(history, visualsById);
  let cursor = input.startsAt;
  let scheduleIndex = 0;

  while (cursor < input.horizonEndsAt && scheduleIndex < input.scheduledTracks.length && planned.length < 200) {
    const previous = history.at(-1);
    const scheduled = input.scheduledTracks[scheduleIndex]!;
    const decision = previous
      ? decideBoundary({
          session: snapshotFromHistory(history, input.newsMode),
          now: cursor,
          boundaryKind: previous.type === "editorial" ? "editorial_ended" : "track_ended",
          finishedTrackDurationSec: Math.max(1, Math.round((previous.endsAt.getTime() - previous.startsAt.getTime()) / 1_000)),
          tracks: input.activeTracks,
          news: input.newsEnabled ? input.editorials.filter((item) => item.kind === "NEWS") : [],
          culture: input.cultureEnabled ? input.editorials.filter((item) => item.kind === "CULTURE") : [],
          preferredTrack: scheduled.track,
          random,
        })
      : { type: "music" as const, track: scheduled.track, queueRevision: 1 };

    if (decision.type === "editorial") {
      const durationSec = Math.max(1, decision.item.durationSec);
      const endsAt = new Date(cursor.getTime() + durationSec * 1_000);
      const visualIds = decision.visual ? [decision.visual.id] : [];
      planned.push({
        type: "editorial",
        trackId: null,
        editorialItemId: decision.item.id,
        stationScheduleId: null,
        startsAt: cursor,
        endsAt,
        visualIds,
      });
      history.push({ type: "editorial", startsAt: cursor, endsAt, item: decision.item, visualIds });
      cursor = endsAt;
      continue;
    }

    const visualSequence = chooseVisualSequence({
      track: decision.track,
      visuals: input.visuals,
      history: visualHistory,
      count: Math.ceil(decision.track.durationSec / 35),
      now: cursor,
      random,
    });
    const visualIds = visualSequence.map((visual) => visual.id);
    for (const [index, visual] of visualSequence.entries()) {
      visualHistory.push({
        visualId: visual.id,
        creator: visual.creator,
        provider: visual.provider,
        occurredAt: new Date(cursor.getTime() + index * 35_000).toISOString(),
      });
    }
    const endsAt = new Date(cursor.getTime() + decision.track.durationSec * 1_000);
    planned.push({
      type: "music",
      trackId: decision.track.id,
      editorialItemId: null,
      stationScheduleId: scheduled.stationScheduleId,
      startsAt: cursor,
      endsAt,
      visualIds,
    });
    history.push({ type: "music", startsAt: cursor, endsAt, track: decision.track, visualIds });
    scheduleIndex += 1;
    cursor = endsAt;
  }

  return planned;
}

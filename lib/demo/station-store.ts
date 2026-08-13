import type {
  BoundaryDecision,
  BoundaryKind,
  NewsMode,
  SessionSnapshot,
  VisualAsset,
} from "@/lib/domain/types";
import { decideBoundary } from "@/lib/scheduler/decide-boundary";
import { chooseVisualSequence } from "@/lib/visuals/matcher";
import { demoCulture, demoNews, demoTracks, demoVisuals } from "@/lib/demo/fixtures";
import { demoFeatureFlags } from "@/lib/demo/runtime";

export type BoundaryEventInput = {
  boundaryEventId: string;
  kind: BoundaryKind;
  finishedObjectId: string;
  finishedAt: string;
  queueRevision: number;
  finishedDurationSec?: number;
};

export class DemoStationStore {
  private readonly sessions = new Map<string, SessionSnapshot>();
  private readonly decisions = new Map<string, BoundaryDecision>();
  private readonly lastSeenAt = new Map<string, Date>();

  constructor(
    private readonly clock: () => Date = () => new Date(),
    private readonly random: () => number = Math.random,
  ) {}

  createSession(newsMode: NewsMode): SessionSnapshot {
    const now = this.clock().toISOString();
    const session: SessionSnapshot = {
      id: crypto.randomUUID(),
      newsMode,
      startedAt: now,
      lastNewsAt: null,
      lastCultureAt: null,
      lastEditorialKind: null,
      recentEvents: [],
      queueRevision: 0,
    };
    this.sessions.set(session.id, session);
    this.lastSeenAt.set(session.id, this.clock());
    return structuredClone(session);
  }

  getSession(sessionId: string): SessionSnapshot | undefined {
    const session = this.sessions.get(sessionId);
    const lastSeen = this.lastSeenAt.get(sessionId);
    if (session && lastSeen && this.clock().getTime() - lastSeen.getTime() >= 24 * 60 * 60 * 1_000) {
      this.sessions.delete(sessionId);
      this.lastSeenAt.delete(sessionId);
      return undefined;
    }
    return session ? structuredClone(session) : undefined;
  }

  updateMode(sessionId: string, newsMode: NewsMode): SessionSnapshot {
    const session = this.sessions.get(sessionId);
    const lastSeen = this.lastSeenAt.get(sessionId);
    if (!session || !lastSeen || this.clock().getTime() - lastSeen.getTime() >= 24 * 60 * 60 * 1_000) {
      this.sessions.delete(sessionId);
      this.lastSeenAt.delete(sessionId);
      throw new Error("SESSION_NOT_FOUND");
    }
    session.newsMode = newsMode;
    this.lastSeenAt.set(sessionId, this.clock());
    return structuredClone(session);
  }

  boundary(sessionId: string, event: BoundaryEventInput): BoundaryDecision {
    const decisionKey = `${sessionId}:${event.boundaryEventId}`;
    const existing = this.decisions.get(decisionKey);
    if (existing) return structuredClone(existing);

    const session = this.sessions.get(sessionId);
    const lastSeen = this.lastSeenAt.get(sessionId);
    if (!session || !lastSeen || this.clock().getTime() - lastSeen.getTime() >= 24 * 60 * 60 * 1_000) {
      this.sessions.delete(sessionId);
      this.lastSeenAt.delete(sessionId);
      throw new Error("SESSION_NOT_FOUND");
    }
    if (session.queueRevision !== event.queueRevision) throw new Error("QUEUE_STALE");
    const now = this.clock();
    const finishedTrack = demoTracks.find((track) => track.id === event.finishedObjectId);

    if (event.kind === "track_ended") {
      session.recentEvents.push({
        type: "TRACK",
        objectId: event.finishedObjectId,
        providerObjectId: finishedTrack?.providerId,
        artistId: finishedTrack?.artistId,
        albumId: finishedTrack?.albumId,
        occurredAt: event.finishedAt,
        durationSec: event.finishedDurationSec ?? finishedTrack?.durationSec ?? 180,
      });
    } else {
      session.recentEvents.push({
        type: "EDITORIAL",
        objectId: event.finishedObjectId,
        occurredAt: event.finishedAt,
        durationSec: event.finishedDurationSec ?? 30,
      });
    }

    const decision = decideBoundary({
      session,
      now,
      boundaryKind: event.kind,
      finishedTrackDurationSec: event.finishedDurationSec ?? finishedTrack?.durationSec ?? 180,
      tracks: demoTracks,
      news: demoFeatureFlags.news ? demoNews : [],
      culture: demoFeatureFlags.culture ? demoCulture : [],
      preferredTrack: finishedTrack
        ? demoTracks[(demoTracks.findIndex((track) => track.id === finishedTrack.id) + 1) % demoTracks.length]
        : undefined,
      random: this.random,
    });

    if (decision.type === "editorial") {
      if (decision.item.kind === "NEWS") session.lastNewsAt = now.toISOString();
      else session.lastCultureAt = now.toISOString();
      session.lastEditorialKind = decision.item.kind;
    } else {
      const visuals: VisualAsset[] = [];
      try {
        visuals.push(
          ...chooseVisualSequence({
            track: decision.track,
            visuals: demoVisuals,
            history: session.recentEvents
              .filter((item) => item.type === "VISUAL" && item.objectId && item.provider)
              .map((item) => ({
                visualId: item.objectId!,
                creator: item.creator,
                provider: item.provider!,
                occurredAt: item.occurredAt,
              })),
            now,
            random: this.random,
            count: Math.ceil(decision.track.durationSec / 35),
          }),
        );
      } catch {
        visuals.push(demoVisuals[0]!);
      }
      decision.visuals = visuals;
      for (const [index, selected] of visuals.entries()) {
        session.recentEvents.push({
          type: "VISUAL",
          objectId: selected.id,
          providerObjectId: selected.providerId,
          creator: selected.creator,
          provider: selected.provider,
          occurredAt: new Date(now.getTime() + index * 35_000).toISOString(),
        });
      }
    }

    session.queueRevision = decision.queueRevision;
    this.lastSeenAt.set(sessionId, now);
    session.recentEvents = session.recentEvents.slice(-250);
    this.decisions.set(decisionKey, structuredClone(decision));
    return structuredClone(decision);
  }
}

declare global {
  var __signalDemoStore: DemoStationStore | undefined;
}

export const demoStationStore = globalThis.__signalDemoStore ?? new DemoStationStore();
if (process.env.NODE_ENV !== "production") globalThis.__signalDemoStore = demoStationStore;

export function getDemoStationState(now = new Date()) {
  const cycleDuration = demoTracks.reduce((sum, track) => sum + track.durationSec, 0);
  let cycleOffset = Math.floor(now.getTime() / 1_000) % cycleDuration;
  let currentIndex = 0;
  for (let index = 0; index < demoTracks.length; index += 1) {
    const duration = demoTracks[index]!.durationSec;
    if (cycleOffset < duration) {
      currentIndex = index;
      break;
    }
    cycleOffset -= duration;
  }
  const currentTrack = demoTracks[currentIndex]!;
  const nextTrack = demoTracks[(currentIndex + 1) % demoTracks.length]!;
  const visualCount = Math.min(demoVisuals.length, Math.max(3, Math.ceil(currentTrack.durationSec / 35)));
  const visuals = Array.from(
    { length: visualCount },
    (_, index) => demoVisuals[(currentIndex + index) % demoVisuals.length]!,
  );
  return {
    serverUtc: now.toISOString(),
    scheduleRevision: 1,
    currentTrack,
    nextTrack,
    offsetSec: cycleOffset,
    visuals,
    newsHeadlines: demoNews.map((item) => ({
      id: item.id,
      title: item.title,
      publisher: "SIGNAL demo",
      publishedAt: item.validFrom,
    })),
    stationStatus: "DEMO" as const,
    featureFlags: { ...demoFeatureFlags, captions: true },
  };
}

import type {
  BoundaryDecision,
  BoundaryKind,
  EditorialCandidate,
  SessionSnapshot,
  Track,
} from "@/lib/domain/types";
import { chooseNextTrack } from "@/lib/music/rotation";
import { CULTURE_TARGET_GAP_MINUTES, MODE_POLICIES } from "@/lib/scheduler/policy";

function minutesSince(value: string | null, now: Date): number {
  if (!value) return Number.POSITIVE_INFINITY;
  return Math.max(0, (now.getTime() - new Date(value).getTime()) / 60_000);
}

function recentSpeechSeconds(session: SessionSnapshot, now: Date): number {
  return session.recentEvents
    .filter(
      (event) =>
        event.type === "EDITORIAL" && now.getTime() - new Date(event.occurredAt).getTime() < 60 * 60 * 1_000,
    )
    .reduce((sum, event) => sum + (event.durationSec ?? 0), 0);
}

function tracksSinceSpeech(session: SessionSnapshot): number {
  let count = 0;
  for (const event of [...session.recentEvents].reverse()) {
    if (event.type === "EDITORIAL") return count;
    if (event.type === "TRACK") count += 1;
  }
  return Number.POSITIVE_INFINITY;
}

function publishable(items: EditorialCandidate[], session: SessionSnapshot, now: Date) {
  const seenIds = new Set(
    session.recentEvents.filter((event) => event.type === "EDITORIAL").map((event) => event.objectId),
  );
  const recentTopics = new Set(
    session.recentEvents
      .filter((event) => now.getTime() - new Date(event.occurredAt).getTime() < 14 * 24 * 60 * 60 * 1_000)
      .flatMap((event) => event.topicKeys ?? []),
  );
  return items
    .filter((item) => {
      if (item.status !== "PUBLISHED" || item.confidence < 0.85) return false;
      if (new Date(item.validFrom) > now) return false;
      if (item.expiresAt && new Date(item.expiresAt) <= now) return false;
      if (seenIds.has(item.id)) return false;
      return !item.topics.some((topic) => recentTopics.has(topic));
    })
    .sort((a, b) => b.score - a.score);
}

function nextMusic(
  tracks: Track[],
  session: SessionSnapshot,
  now: Date,
  random: () => number,
  preferredTrack?: Track,
): BoundaryDecision {
  const trackHistory = session.recentEvents
    .filter((event) => event.type === "TRACK" && event.objectId && event.artistId)
    .map((event) => ({
      trackId: event.objectId!,
      artistId: event.artistId!,
      albumId: event.albumId,
      occurredAt: event.occurredAt,
    }));
  return {
    type: "music",
    track: preferredTrack?.active
      ? preferredTrack
      : chooseNextTrack({ tracks, history: trackHistory, now, random }),
    queueRevision: session.queueRevision + 1,
  };
}

export function decideBoundary(input: {
  session: SessionSnapshot;
  now: Date;
  boundaryKind?: BoundaryKind;
  finishedTrackDurationSec: number;
  tracks: Track[];
  news: EditorialCandidate[];
  culture: EditorialCandidate[];
  preferredTrack?: Track;
  random?: () => number;
}): BoundaryDecision {
  const random = input.random ?? Math.random;
  const music = () => nextMusic(input.tracks, input.session, input.now, random, input.preferredTrack);
  if (input.boundaryKind === "editorial_ended" || input.finishedTrackDurationSec < 90) return music();

  const policy = MODE_POLICIES[input.session.newsMode];
  if (tracksSinceSpeech(input.session) < policy.minimumTracksBetweenSpeech) return music();

  const speechUsed = recentSpeechSeconds(input.session, input.now);
  const news = publishable(input.news, input.session, input.now).filter(
    (item) => speechUsed + item.durationSec <= policy.speechCeilingSeconds,
  );
  const culture = publishable(input.culture, input.session, input.now).filter(
    (item) => speechUsed + item.durationSec <= policy.speechCeilingSeconds,
  );

  const newsRatio = minutesSince(input.session.lastNewsAt, input.now) / policy.newsTargetGapMinutes;
  const cultureRatio = minutesSince(input.session.lastCultureAt, input.now) / CULTURE_TARGET_GAP_MINUTES;
  const eligibleNews = newsRatio >= 1 && news.length > 0;
  const eligibleCulture =
    cultureRatio >= 1 && culture.length > 0 && input.session.lastEditorialKind !== "CULTURE";

  let item: EditorialCandidate | undefined;
  if (eligibleNews && eligibleCulture) {
    if (newsRatio === cultureRatio) {
      item = input.session.lastEditorialKind === "NEWS" ? culture[0] : news[0];
    } else {
      item = newsRatio > cultureRatio ? news[0] : culture[0];
    }
  } else if (eligibleNews) item = news[0];
  else if (eligibleCulture) item = culture[0];

  if (!item || !item.audioUrl) return music();
  return {
    type: "editorial",
    item,
    audio: { url: item.audioUrl, durationSec: item.durationSec, transcript: item.radioScript },
    visual: item.visual,
    queueRevision: input.session.queueRevision + 1,
  };
}

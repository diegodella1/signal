import type { Track } from "@/lib/domain/types";

export type TrackHistoryEntry = {
  trackId: string;
  artistId: string;
  albumId?: string | null;
  occurredAt: string;
};

type ScoreContext = {
  freshness: number;
  transitionCompatibility: number;
};

const clamp = (value: number) => Math.max(0, Math.min(1, value));

function metadataQuality(track: Track): number {
  const fields = [track.title, track.artistName, track.sourceUrl, track.licenseUrl, track.creditLine];
  const base = fields.filter(Boolean).length / fields.length;
  return clamp(base * 0.8 + (track.tags.length > 0 ? 0.2 : 0));
}

export function scoreTrack(track: Track, context: ScoreContext): number {
  return (
    0.3 * clamp(track.curatorRating) +
    0.2 * clamp(context.freshness) +
    0.15 * clamp(context.transitionCompatibility) +
    0.15 * metadataQuality(track) +
    0.1 * clamp(track.popularity ?? 0.5) +
    0.1 * clamp(track.visualMatchCoverage ?? 0.5)
  );
}

function minutesBetween(now: Date, iso: string): number {
  return (now.getTime() - new Date(iso).getTime()) / 60_000;
}

function isEligible(track: Track, history: TrackHistoryEntry[], now: Date): boolean {
  if (!track.active) return false;
  return !history.some((event) => {
    const ageMinutes = minutesBetween(now, event.occurredAt);
    if (event.trackId === track.id && ageMinutes < 8 * 60) return true;
    if (event.artistId === track.artistId && ageMinutes < 90) return true;
    return Boolean(track.albumId && event.albumId === track.albumId && ageMinutes < 3 * 60);
  });
}

function weightedPick<T extends { weight: number }>(items: T[], random: () => number): T {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  let cursor = Math.max(0, Math.min(0.999999, random())) * total;
  for (const item of items) {
    cursor -= item.weight;
    if (cursor <= 0) return item;
  }
  return items[items.length - 1]!;
}

export function chooseNextTrack(input: {
  tracks: Track[];
  history: TrackHistoryEntry[];
  now: Date;
  previousTrack?: Track;
  random?: () => number;
}): Track {
  const random = input.random ?? Math.random;
  let eligible = input.tracks.filter((track) => isEligible(track, input.history, input.now));

  // Dead air is worse than a relaxed artist/album cooldown. Exact track remains last resort.
  if (eligible.length === 0) {
    eligible = input.tracks.filter(
      (track) =>
        track.active &&
        !input.history.some(
          (event) => event.trackId === track.id && minutesBetween(input.now, event.occurredAt) < 8 * 60,
        ),
    );
  }
  if (eligible.length === 0) eligible = input.tracks.filter((track) => track.active);
  if (eligible.length === 0) throw new Error("NO_ACTIVE_TRACKS");

  const lastPlayedByTrack = new Map<string, Date>();
  for (const event of input.history) lastPlayedByTrack.set(event.trackId, new Date(event.occurredAt));

  const scored = eligible
    .map((track) => {
      const lastPlayed = lastPlayedByTrack.get(track.id);
      const freshness = lastPlayed
        ? clamp((input.now.getTime() - lastPlayed.getTime()) / (8 * 60 * 60 * 1_000))
        : 1;
      const previousEnergy = input.previousTrack?.energy;
      const transitionCompatibility =
        previousEnergy == null || track.energy == null ? 0.6 : 1 - Math.abs(previousEnergy - track.energy);
      return { track, weight: Math.max(0.01, scoreTrack(track, { freshness, transitionCompatibility })) };
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 25);

  return weightedPick(scored, random).track;
}

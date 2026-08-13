import "server-only";

import { mapTrack } from "@/lib/db/mappers";
import { chooseNextTrack, type TrackHistoryEntry } from "@/lib/music/rotation";
import type { JobHandler } from "@/lib/jobs/types";

const horizonMs = 6 * 60 * 60 * 1_000;

export const refreshSchedule: JobHandler = async ({ tx, dryRun, now }) => {
  const tracks = await tx.track.findMany({ where: { active: true }, take: 1_000 });
  if (tracks.length < 2) throw new Error("At least two active tracks are required to schedule SIGNAL.");
  if (!dryRun) {
    await tx.stationSchedule.deleteMany({
      where: { startsAt: { gt: now }, locked: false, track: { active: false } },
    });
  }
  const existing = await tx.stationSchedule.findMany({
    where: { startsAt: { gt: new Date(now.getTime() - 8 * 60 * 60 * 1_000) } }, include: { track: true }, orderBy: { startsAt: "asc" }, take: 500,
  });
  const future = existing.filter((row) => row.endsAt > now);
  const last = future.at(-1);
  let cursor = last?.endsAt ?? new Date(now.getTime() + 2_000);
  const target = new Date(now.getTime() + horizonMs);
  const history: TrackHistoryEntry[] = existing.map((row) => ({ trackId: row.trackId, artistId: row.track.artistId, albumId: row.track.albumId, occurredAt: row.startsAt.toISOString() }));
  let previous = last ? mapTrack(last.track) : undefined;
  const candidates = tracks.map(mapTrack);
  const maxRevision = await tx.stationSchedule.aggregate({ _max: { revision: true } });
  const revision = (maxRevision._max.revision ?? 0n) + 1n;
  const inserts: Array<{ trackId: string; startsAt: Date; endsAt: Date; revision: bigint }> = [];
  while (cursor < target && inserts.length < 200) {
    const selected = chooseNextTrack({ tracks: candidates, history, now: cursor, previousTrack: previous });
    const startsAt = cursor;
    cursor = new Date(cursor.getTime() + selected.durationSec * 1_000);
    inserts.push({ trackId: selected.id, startsAt, endsAt: cursor, revision });
    history.push({ trackId: selected.id, artistId: selected.artistId, albumId: selected.albumId, occurredAt: startsAt.toISOString() });
    previous = selected;
  }
  if (!dryRun && inserts.length) await tx.stationSchedule.createMany({ data: inserts, skipDuplicates: true });
  return { activeTracks: tracks.length, retained: future.length, inserted: inserts.length, revision: Number(revision), dryRun };
};

import { describe, expect, it } from "vitest";
import { planBroadcastTimeline } from "@/lib/broadcast/planner-core";
import { projectLiveOffset, resolveBroadcastPosition } from "@/lib/broadcast/timeline";
import { getDemoStationState } from "@/lib/demo/station-store";
import { getMockEditorial, getMockTrack, getMockVisual } from "../factories";

const segments = [
  { id: "music-1", startsAt: new Date("2026-08-13T10:00:00.000Z"), endsAt: new Date("2026-08-13T10:05:30.000Z") },
  { id: "news-1", startsAt: new Date("2026-08-13T10:05:30.000Z"), endsAt: new Date("2026-08-13T10:06:00.000Z") },
  { id: "music-2", startsAt: new Date("2026-08-13T10:06:00.000Z"), endsAt: new Date("2026-08-13T10:10:00.000Z") },
];

describe("global broadcast timeline", () => {
  it("gives every listener the same segment and offset for the same instant", () => {
    const now = new Date("2026-08-13T10:03:12.500Z");

    const listenerA = resolveBroadcastPosition(segments, now);
    const listenerB = resolveBroadcastPosition(segments, now);

    expect(listenerA).toEqual(listenerB);
    expect(listenerA).toMatchObject({ current: { id: "music-1" }, next: { id: "news-1" }, offsetSec: 192.5 });
  });

  it("joins an editorial already on air instead of starting it from the beginning", () => {
    expect(resolveBroadcastPosition(segments, new Date("2026-08-13T10:05:37.000Z"))).toMatchObject({
      current: { id: "news-1" },
      next: { id: "music-2" },
      offsetSec: 7,
    });
  });

  it("uses half-open boundaries so the exact end belongs to the next segment", () => {
    expect(resolveBroadcastPosition(segments, new Date("2026-08-13T10:05:30.000Z"))).toMatchObject({
      current: { id: "news-1" },
      offsetSec: 0,
    });
  });

  it("adds response transit time when seeking a listener to live", () => {
    expect(projectLiveOffset({
      offsetSec: 7,
      serverUtc: "2026-08-13T10:05:37.000Z",
      endsAt: "2026-08-13T10:06:00.000Z",
    }, new Date("2026-08-13T10:05:39.250Z"))).toBe(9.25);
  });

  it("builds one deterministic demo manifest for simultaneous listeners", () => {
    const now = new Date("2026-08-13T10:07:11.000Z");
    const listenerA = getDemoStationState(now);
    const listenerB = getDemoStationState(now);

    expect(listenerA.current).toEqual(listenerB.current);
    expect(listenerA.next).toEqual(listenerB.next);
    expect(listenerA.current.offsetSec).toBeGreaterThanOrEqual(0);
  });

  it("plans one shared editorial without consuming the next scheduled track", () => {
    const trackA = getMockTrack({ id: "00000000-0000-4000-8000-000000000001", durationSec: 120 });
    const trackB = getMockTrack({ id: "00000000-0000-4000-8000-000000000002", providerId: "track-2", durationSec: 180 });
    const cursor = new Date("2026-08-13T10:00:00.000Z");
    const history = [
      { type: "music" as const, startsAt: new Date("2026-08-13T09:54:00.000Z"), endsAt: new Date("2026-08-13T09:56:00.000Z"), track: trackA, visualIds: [] },
      { type: "music" as const, startsAt: new Date("2026-08-13T09:56:00.000Z"), endsAt: new Date("2026-08-13T09:58:00.000Z"), track: trackB, visualIds: [] },
      { type: "music" as const, startsAt: new Date("2026-08-13T09:58:00.000Z"), endsAt: cursor, track: trackA, visualIds: [] },
    ];

    const planned = planBroadcastTimeline({
      startsAt: cursor,
      horizonEndsAt: new Date("2026-08-13T10:06:00.000Z"),
      history,
      scheduledTracks: [
        { stationScheduleId: "schedule-1", track: trackB },
        { stationScheduleId: "schedule-2", track: trackA },
      ],
      activeTracks: [trackA, trackB],
      editorials: [getMockEditorial({ durationSec: 30 })],
      visuals: [getMockVisual()],
      newsMode: "MORE",
      newsEnabled: true,
      cultureEnabled: false,
      random: () => 0,
    });

    expect(planned[0]).toMatchObject({ type: "editorial", editorialItemId: "20000000-0000-4000-8000-000000000001", startsAt: cursor });
    expect(planned[1]).toMatchObject({ type: "music", stationScheduleId: "schedule-1", trackId: trackB.id, startsAt: planned[0]?.endsAt });
    expect(planned[2]).toMatchObject({ type: "music", stationScheduleId: "schedule-2", trackId: trackA.id, startsAt: planned[1]?.endsAt });
  });
});

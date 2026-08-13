import { describe, expect, it } from "vitest";
import { decideBoundary } from "@/lib/scheduler/decide-boundary";
import { getMockEditorial, getMockSession, getMockTrack } from "../factories";

describe("decideBoundary", () => {
  const now = new Date("2026-08-12T11:00:00.000Z");

  it("chooses overdue news over less-overdue culture", () => {
    const session = getMockSession({
      lastNewsAt: "2026-08-12T10:20:00.000Z",
      lastCultureAt: "2026-08-12T10:30:00.000Z",
      recentEvents: [
        { type: "TRACK", occurredAt: "2026-08-12T10:40:00.000Z", durationSec: 240 },
        { type: "TRACK", occurredAt: "2026-08-12T10:46:00.000Z", durationSec: 240 },
        { type: "TRACK", occurredAt: "2026-08-12T10:52:00.000Z", durationSec: 240 },
      ],
    });

    const result = decideBoundary({
      session,
      now,
      finishedTrackDurationSec: 240,
      tracks: [getMockTrack()],
      news: [getMockEditorial()],
      culture: [getMockEditorial({ id: "culture-1", kind: "CULTURE", franchise: "RABBIT_HOLE" })],
      random: () => 0,
    });

    expect(result.type).toBe("editorial");
    if (result.type === "editorial") expect(result.item.kind).toBe("NEWS");
  });

  it("forces music after a short track", () => {
    const result = decideBoundary({
      session: getMockSession({ lastNewsAt: null }),
      now,
      finishedTrackDurationSec: 89,
      tracks: [getMockTrack()],
      news: [getMockEditorial()],
      culture: [],
      random: () => 0,
    });

    expect(result.type).toBe("music");
  });

  it("always returns music after editorial", () => {
    const result = decideBoundary({
      session: getMockSession(),
      now,
      boundaryKind: "editorial_ended",
      finishedTrackDurationSec: 240,
      tracks: [getMockTrack()],
      news: [getMockEditorial()],
      culture: [],
      random: () => 0,
    });

    expect(result.type).toBe("music");
  });

  it("follows the global schedule when a preferred active track is supplied", () => {
    const preferred = getMockTrack({ id: "00000000-0000-4000-8000-000000000099", title: "Scheduled next" });
    const result = decideBoundary({
      session: getMockSession(),
      now,
      boundaryKind: "editorial_ended",
      finishedTrackDurationSec: 240,
      tracks: [getMockTrack(), preferred],
      news: [],
      culture: [],
      preferredTrack: preferred,
      random: () => 0,
    });
    expect(result.type).toBe("music");
    if (result.type === "music") expect(result.track.id).toBe(preferred.id);
  });

  it("respects rolling speech ceiling", () => {
    const session = getMockSession({
      newsMode: "LESS",
      lastNewsAt: null,
      recentEvents: [
        { type: "EDITORIAL", occurredAt: "2026-08-12T10:30:00.000Z", durationSec: 180 },
        { type: "TRACK", occurredAt: "2026-08-12T10:45:00.000Z", durationSec: 240 },
        { type: "TRACK", occurredAt: "2026-08-12T10:50:00.000Z", durationSec: 240 },
        { type: "TRACK", occurredAt: "2026-08-12T10:55:00.000Z", durationSec: 240 },
        { type: "TRACK", occurredAt: "2026-08-12T10:59:00.000Z", durationSec: 240 },
      ],
    });

    const result = decideBoundary({
      session,
      now,
      finishedTrackDurationSec: 240,
      tracks: [getMockTrack()],
      news: [getMockEditorial()],
      culture: [],
      random: () => 0,
    });

    expect(result.type).toBe("music");
  });
});

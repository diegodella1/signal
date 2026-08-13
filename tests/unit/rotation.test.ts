import { describe, expect, it } from "vitest";
import { chooseNextTrack, scoreTrack } from "@/lib/music/rotation";
import { getMockTrack } from "../factories";

describe("music rotation", () => {
  it("excludes recently heard tracks, artists and albums", () => {
    const now = new Date("2026-08-12T12:00:00.000Z");
    const tracks = [
      getMockTrack({ id: "a", providerId: "a" }),
      getMockTrack({ id: "b", providerId: "b", artistId: "artist-b", albumId: "album-b" }),
    ];
    const selected = chooseNextTrack({
      tracks,
      now,
      history: [{ trackId: "a", artistId: "artist-1", albumId: "album-1", occurredAt: now.toISOString() }],
      random: () => 0,
    });

    expect(selected.id).toBe("b");
  });

  it("rewards curator rating and visual coverage", () => {
    const strong = getMockTrack({ curatorRating: 1, visualMatchCoverage: 1 });
    const weak = getMockTrack({ curatorRating: 0.2, visualMatchCoverage: 0.1 });
    expect(scoreTrack(strong, { freshness: 1, transitionCompatibility: 1 })).toBeGreaterThan(
      scoreTrack(weak, { freshness: 1, transitionCompatibility: 1 }),
    );
  });
});

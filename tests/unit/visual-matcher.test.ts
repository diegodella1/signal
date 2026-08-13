import { describe, expect, it } from "vitest";
import { chooseVisual, chooseVisualSequence } from "@/lib/visuals/matcher";
import { getMockTrack, getMockVisual } from "../factories";

describe("visual matcher", () => {
  it("chooses compatible unseen visual deterministically", () => {
    const visual = chooseVisual({
      track: getMockTrack({ tags: ["ambient"], energy: 0.2, brightness: 0.3 }),
      visuals: [
        getMockVisual({ id: "loud", moodTags: ["dramatic"], visualEnergy: 0.95 }),
        getMockVisual({ id: "calm", moodTags: ["contemplative"], visualEnergy: 0.2 }),
      ],
      history: [],
      random: () => 0,
    });

    expect(visual.id).toBe("calm");
  });

  it("never returns unsafe assets", () => {
    const safe = getMockVisual({ id: "safe" });
    const selected = chooseVisual({
      track: getMockTrack(),
      visuals: [getMockVisual({ id: "unsafe", safeForDisplay: false }), safe],
      history: [],
      random: () => 0,
    });
    expect(selected.id).toBe("safe");
  });
});

describe("chooseVisualSequence", () => {
  it("plans slow-changing assets without an immediate asset or creator repeat", () => {
    const track = getMockTrack();
    const visuals = [
      getMockVisual({ id: "10000000-0000-4000-8000-000000000001", provider: "MET", creator: "A" }),
      getMockVisual({ id: "10000000-0000-4000-8000-000000000002", provider: "AIC", creator: "B" }),
      getMockVisual({ id: "10000000-0000-4000-8000-000000000003", provider: "NASA", creator: "C" }),
    ];
    const sequence = chooseVisualSequence({ track, visuals, history: [], count: 3, now: new Date("2026-08-12T11:00:00Z"), random: () => 0 });
    expect(new Set(sequence.map((visual) => visual.id)).size).toBe(3);
  });

  it("limits NASA to an accent when museum visuals are available", () => {
    const visuals = [
      ...Array.from({ length: 6 }, (_, index) => getMockVisual({
        id: `10000000-0000-4000-8000-0000000001${String(index).padStart(2, "0")}`,
        provider: "AIC",
        providerId: `aic-${index}`,
        creator: `AIC ${index}`,
      })),
      ...Array.from({ length: 6 }, (_, index) => getMockVisual({
        id: `10000000-0000-4000-8000-0000000002${String(index).padStart(2, "0")}`,
        provider: "MET",
        providerId: `met-${index}`,
        creator: `MET ${index}`,
      })),
      ...Array.from({ length: 6 }, (_, index) => getMockVisual({
        id: `10000000-0000-4000-8000-0000000003${String(index).padStart(2, "0")}`,
        provider: "NASA",
        providerId: `nasa-${index}`,
        creator: `NASA ${index}`,
      })),
    ];

    const sequence = chooseVisualSequence({
      track: getMockTrack(),
      visuals,
      history: [],
      count: 10,
      now: new Date("2026-08-12T11:00:00Z"),
      random: () => 0,
    });

    expect(sequence.filter((visual) => visual.provider === "NASA").length).toBeLessThanOrEqual(1);
    expect(sequence.filter((visual) => visual.provider === "AIC" || visual.provider === "MET").length).toBeGreaterThanOrEqual(9);
  });
});

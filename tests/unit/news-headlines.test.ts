import { describe, expect, it } from "vitest";
import { selectNewsHeadlines } from "@/lib/news/headlines";

const at = new Date("2026-08-12T20:00:00.000Z");
const retrievedAt = new Date("2026-08-12T19:55:00.000Z");

describe("selectNewsHeadlines", () => {
  it("rejects space, entertainment, sport and other low-impact headlines", () => {
    const headlines = selectNewsHeadlines([
      { id: "world", title: "UN warns deadly conflict is displacing thousands and blocking humanitarian aid", publisher: "UN News", publishedAt: at, retrievedAt },
      { id: "space", title: "NASA telescope captures new image of a distant galaxy", publisher: "NASA", publishedAt: at, retrievedAt },
      { id: "celebrity", title: "Celebrity singer marries actor at private wedding", publisher: "Wire A", publishedAt: at, retrievedAt },
      { id: "sport", title: "World Cup football team reaches final", publisher: "Wire B", publishedAt: at, retrievedAt },
    ], { now: at });

    expect(headlines.map((headline) => headline.id)).toEqual(["world"]);
  });

  it("ranks consequential stories, removes near duplicates and limits publisher dominance", () => {
    const headlines = selectNewsHeadlines([
      { id: "ceasefire-a", title: "UN Security Council calls for ceasefire after deadly attacks displace civilians", publisher: "Wire A", publishedAt: at, retrievedAt },
      { id: "ceasefire-b", title: "Security Council calls for ceasefire after attacks displace civilians", publisher: "Wire B", publishedAt: at, retrievedAt },
      { id: "election", title: "Government calls national election after parliament leadership challenge", publisher: "Wire A", publishedAt: at, retrievedAt },
      { id: "quake", title: "Deadly earthquake triggers humanitarian emergency across coastal region", publisher: "Wire A", publishedAt: at, retrievedAt },
      { id: "rates", title: "Central bank cuts interest rates as unemployment rises", publisher: "Wire B", publishedAt: null, retrievedAt },
      { id: "climate", title: "Global climate summit agrees new emissions targets", publisher: "Wire C", publishedAt: at, retrievedAt },
    ], { now: at, limit: 4, maxPerPublisher: 2 });

    expect(headlines).toHaveLength(4);
    expect(headlines.filter((headline) => headline.publisher === "Wire A")).toHaveLength(2);
    expect(headlines.filter((headline) => headline.id.startsWith("ceasefire"))).toHaveLength(1);
    expect(headlines.find((headline) => headline.id === "rates")?.publishedAt).toBeNull();
  });
});

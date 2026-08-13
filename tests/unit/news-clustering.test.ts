import { describe, expect, it } from "vitest";
import { normalizedTitleTokens, titleSimilarity } from "@/lib/jobs/ingest-news";

describe("news title clustering", () => {
  it("normalizes word order and stop words", () => {
    expect(normalizedTitleTokens("The Observatory Releases a New Sky Map")).toEqual(["observatory", "releases", "new", "sky", "map"]);
  });

  it("groups materially equivalent headlines but separates different stories", () => {
    expect(titleSimilarity("Observatory releases new public map of the sky", "New sky map released by public observatory")).toBeGreaterThan(0.58);
    expect(titleSimilarity("Observatory releases new public map", "Museum restores a ceramic vessel")).toBe(0);
  });
});

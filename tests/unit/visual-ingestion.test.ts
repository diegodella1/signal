import { describe, expect, it } from "vitest";
import { allocateVisualBudgets, buildVisualSearchTasks } from "@/lib/jobs/ingest-visuals";
import type { ImportedVisual } from "@/lib/providers/types";
import { enrichVisualTags } from "@/lib/visuals/enrich-tags";

describe("visual ingestion mix", () => {
  it("keeps NASA scarce while prioritizing museum art and photography", () => {
    const budgets = allocateVisualBudgets(["MET", "AIC", "NASA"], 100);

    expect(budgets).toEqual({ MET: 34, AIC: 58, NASA: 8 });
    expect(Object.values(budgets).reduce((sum, value) => sum + value, 0)).toBe(100);
  });

  it("anchors museum searches in photography and splits the full budget", () => {
    const tasks = buildVisualSearchTasks("AIC", 58, 10);

    expect(tasks[0]?.query).toBe("photography");
    expect(tasks.reduce((sum, task) => sum + task.limit, 0)).toBe(58);
    expect(new Set(tasks.map((task) => task.query)).size).toBe(tasks.length);
  });

  it("adds useful visual matching tags from museum metadata", () => {
    const visual = {
      provider: "AIC",
      providerId: "photo-1",
      sourceUrl: "https://example.com/object",
      imageUrl: "https://example.com/image.jpg",
      thumbnailUrl: null,
      title: "A quiet city street",
      creator: "Photographer",
      dateLabel: "1901",
      medium: "Gelatin silver print",
      department: "Photography",
      description: null,
      rightsStatus: "PUBLIC_DOMAIN",
      licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
      creditLine: "Museum",
      rightsNotes: null,
      width: 1200,
      height: 900,
      tags: [],
      safeForDisplay: false,
      metadata: {},
    } satisfies ImportedVisual;

    expect(enrichVisualTags(visual)).toEqual(expect.arrayContaining(["art", "photography", "urban"]));
  });
});

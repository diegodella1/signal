import "server-only";

import { z } from "zod";
import { fetchProviderJson } from "@/lib/providers/http";
import type { ImportedVisual, VisualProviderAdapter } from "@/lib/providers/types";

const nasaResponseSchema = z.object({ collection: z.object({ items: z.array(z.object({
  href: z.string().optional(), data: z.array(z.object({ nasa_id: z.string(), title: z.string(), media_type: z.string(), center: z.string().optional(), photographer: z.string().optional(), keywords: z.array(z.string()).optional(), description: z.string().optional(), date_created: z.string().optional(), secondary_creator: z.string().optional() }).passthrough()),
  links: z.array(z.object({ href: z.string(), rel: z.string().optional(), render: z.string().optional() }).passthrough()).optional(),
}).passthrough()) }).passthrough() }).passthrough();

export function parseNasaResponse(value: unknown): ImportedVisual[] {
  const response = nasaResponseSchema.parse(value);
  return response.collection.items.flatMap((item) => {
    const data = item.data[0];
    const image = item.links?.find((link) => link.render === "image")?.href;
    if (!data || data.media_type !== "image" || !image) return [];
    const creator = data.photographer ?? data.secondary_creator ?? data.center ?? "NASA";
    return [{
      provider: "NASA" as const, providerId: data.nasa_id, sourceUrl: `https://images.nasa.gov/details/${encodeURIComponent(data.nasa_id)}`,
      imageUrl: image, thumbnailUrl: image, title: data.title, creator, dateLabel: data.date_created ?? null,
      medium: "Digital image", department: data.center ?? null, description: data.description ?? null, rightsStatus: "US_GOV_WORK" as const,
      licenseUrl: "https://www.nasa.gov/nasa-brand-center/images-and-media/", creditLine: `${data.title} · ${creator} / NASA`,
      rightsNotes: "NASA media requires manual review for third-party material, marks, and identifiable people.", width: null, height: null,
      tags: (data.keywords ?? []).map((tag) => tag.toLowerCase()).slice(0, 30), safeForDisplay: false,
      metadata: { collectionHref: item.href ?? null, center: data.center ?? null },
    }];
  });
}

export class NasaProvider implements VisualProviderAdapter {
  readonly name = "NASA" as const;
  async search(query: string, limit: number) {
    const url = new URL("https://images-api.nasa.gov/search");
    url.searchParams.set("q", query.slice(0, 100));
    url.searchParams.set("media_type", "image");
    url.searchParams.set("page_size", String(Math.min(100, limit)));
    return parseNasaResponse(await fetchProviderJson(url, nasaResponseSchema));
  }
}

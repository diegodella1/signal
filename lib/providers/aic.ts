import "server-only";

import { z } from "zod";
import { fetchProviderJson } from "@/lib/providers/http";
import type { ImportedVisual, VisualProviderAdapter } from "@/lib/providers/types";

const aicItemSchema = z.object({
  id: z.number().int(), title: z.string(), image_id: z.string().nullable().optional(), is_public_domain: z.boolean().optional(),
  artist_display: z.string().nullable().optional(), date_display: z.string().nullable().optional(), medium_display: z.string().nullable().optional(),
  department_title: z.string().nullable().optional(), credit_line: z.string().nullable().optional(), description: z.string().nullable().optional(),
  thumbnail: z.object({ width: z.number().nullable().optional(), height: z.number().nullable().optional(), lqip: z.string().optional(), alt_text: z.string().nullable().optional() }).nullable().optional(),
  classification_titles: z.array(z.string()).optional(), term_titles: z.array(z.string()).optional(),
}).passthrough();
const aicResponseSchema = z.object({ config: z.object({ iiif_url: z.url() }).passthrough(), data: z.array(aicItemSchema) }).passthrough();

export function parseAicResponse(value: unknown): ImportedVisual[] {
  const response = aicResponseSchema.parse(value);
  return response.data.flatMap((item) => {
    if (!item.is_public_domain || !item.image_id) return [];
    const tags = [...new Set([...(item.classification_titles ?? []), ...(item.term_titles ?? [])].map((tag) => tag.toLowerCase()))].slice(0, 30);
    return [{
      provider: "AIC" as const, providerId: String(item.id), sourceUrl: `https://www.artic.edu/artworks/${item.id}`,
      imageUrl: `${response.config.iiif_url}/${item.image_id}/full/843,/0/default.jpg`,
      thumbnailUrl: `${response.config.iiif_url}/${item.image_id}/full/400,/0/default.jpg`, title: item.title,
      creator: item.artist_display || null, dateLabel: item.date_display || null, medium: item.medium_display || null,
      department: item.department_title || null, description: item.description || null, rightsStatus: "PUBLIC_DOMAIN" as const,
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/", creditLine: item.credit_line || `${item.title} · Art Institute of Chicago`,
      rightsNotes: "AIC API marks this artwork public domain.", width: item.thumbnail?.width ?? null, height: item.thumbnail?.height ?? null,
      tags, safeForDisplay: false, metadata: { imageId: item.image_id, lqip: item.thumbnail?.lqip ?? null, altText: item.thumbnail?.alt_text ?? null },
    }];
  });
}

export class AicProvider implements VisualProviderAdapter {
  readonly name = "AIC" as const;
  async search(query: string, limit: number) {
    const url = new URL("https://api.artic.edu/api/v1/artworks/search");
    url.searchParams.set("q", query.slice(0, 100));
    url.searchParams.set("limit", String(Math.min(100, limit)));
    url.searchParams.set("fields", "id,title,image_id,is_public_domain,artist_display,date_display,medium_display,department_title,credit_line,description,thumbnail,classification_titles,term_titles");
    return parseAicResponse(await fetchProviderJson(url, aicResponseSchema));
  }
}

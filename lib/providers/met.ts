import "server-only";

import { z } from "zod";
import { ServiceError } from "@/lib/api/errors";
import { fetchProviderJson } from "@/lib/providers/http";
import type { ImportedVisual, VisualProviderAdapter } from "@/lib/providers/types";

const metObjectSchema = z.object({
  objectID: z.number().int(), isPublicDomain: z.boolean(), primaryImage: z.string().default(""), primaryImageSmall: z.string().optional(),
  objectURL: z.string().default(""), title: z.string().default("Untitled"), artistDisplayName: z.string().optional(), objectDate: z.string().optional(),
  medium: z.string().optional(), department: z.string().optional(), creditLine: z.string().optional(),
  tags: z.array(z.object({ term: z.string() }).passthrough()).nullable().optional(), dimensions: z.string().optional(),
}).passthrough();
const metSearchSchema = z.object({ total: z.number().int(), objectIDs: z.array(z.number().int()).nullable() }).passthrough();

export function parseMetObject(value: unknown): ImportedVisual | null {
  const item = metObjectSchema.parse(value);
  if (!item.isPublicDomain || !item.primaryImage || !item.objectURL) return null;
  return {
    provider: "MET", providerId: String(item.objectID), sourceUrl: item.objectURL, imageUrl: item.primaryImage,
    thumbnailUrl: item.primaryImageSmall || null, title: item.title, creator: item.artistDisplayName || null, dateLabel: item.objectDate || null,
    medium: item.medium || null, department: item.department || null, description: null, rightsStatus: "PUBLIC_DOMAIN",
    licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/", creditLine: item.creditLine || `${item.title} · The Metropolitan Museum of Art`,
    rightsNotes: "The Met API marks this object public domain.", width: null, height: null,
    tags: (item.tags ?? []).map((tag) => tag.term.toLowerCase()).slice(0, 30), safeForDisplay: false,
    metadata: { dimensions: item.dimensions ?? null },
  };
}

export class MetProvider implements VisualProviderAdapter {
  readonly name = "MET" as const;
  async search(query: string, limit: number) {
    const search = new URL("https://collectionapi.metmuseum.org/public/collection/v1/search");
    search.searchParams.set("q", query.slice(0, 100));
    search.searchParams.set("hasImages", "true");
    const result = await fetchProviderJson(search, metSearchSchema);
    const ids = (result.objectIDs ?? []).slice(0, Math.min(100, limit));
    const records: ImportedVisual[] = [];
    for (const id of ids) {
      try {
        const value = await fetchProviderJson(`https://collectionapi.metmuseum.org/public/collection/v1/objects/${id}`, metObjectSchema);
        const record = parseMetObject(value);
        if (record) records.push(record);
      } catch (error) {
        // Search results can briefly reference deleted objects; one stale ID must not discard a full provider batch.
        if (error instanceof ServiceError && /^Provider returned (403|404|410)\.$/.test(error.message)) continue;
        throw error;
      }
    }
    return records;
  }
}

import "server-only";

import { z } from "zod";
import { ServiceError } from "@/lib/api/errors";
import { getEnv } from "@/lib/env";
import { fetchProviderJson } from "@/lib/providers/http";
import type { ImportedTrack } from "@/lib/providers/types";

const jamendoTrackSchema = z.object({
  id: z.coerce.string().min(1),
  name: z.string().trim().min(1),
  duration: z.coerce.number().int(),
  artist_id: z.coerce.string().min(1),
  artist_name: z.string().trim().min(1),
  album_id: z.coerce.string().optional(),
  album_name: z.string().optional(),
  audio: z.url(),
  audiodownload: z.string().optional(),
  image: z.url().optional(),
  shareurl: z.url(),
  license_ccurl: z.url(),
  tags: z.object({ genres: z.array(z.string()).optional(), instruments: z.array(z.string()).optional(), vartags: z.array(z.string()).optional() }).optional(),
  musicinfo: z.object({
    tags: z.object({ genres: z.array(z.string()).optional(), instruments: z.array(z.string()).optional(), vartags: z.array(z.string()).optional() }).optional(),
  }).passthrough().optional(),
  popularity_total: z.coerce.number().optional(),
  releasedate: z.string().optional(),
}).passthrough();

export const jamendoFeaturedGenres = ["jazz", "electronic", "lounge", "world", "songwriter", "classical", "soundtrack", "relaxation"] as const;

const jamendoResponseSchema = z.object({
  headers: z.object({ status: z.string() }).passthrough(),
  results: z.array(jamendoTrackSchema),
}).passthrough();

function licenseCode(url: string) {
  const match = new URL(url).pathname.match(/\/licenses\/([a-z-]+)\/(\d\.\d)/i);
  return match ? `CC ${match[1]!.toUpperCase()} ${match[2]}` : "Creative Commons";
}

function creativeCommonsUrl(value: string) {
  const url = new URL(value);
  if (!url.hostname.endsWith("creativecommons.org")) return null;
  if (url.protocol === "http:") url.protocol = "https:";
  return url.protocol === "https:" ? url.toString() : null;
}

export function buildJamendoFeaturedUrl(clientId: string, genre: string, limit: number) {
  const url = new URL("https://api.jamendo.com/v3.0/tracks/");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("format", "json");
  url.searchParams.set("audioformat", "mp32");
  url.searchParams.set("include", "licenses musicinfo stats");
  url.searchParams.set("limit", String(Math.min(100, Math.max(1, Math.floor(limit)))));
  url.searchParams.set("featured", "1");
  url.searchParams.set("tags", genre.slice(0, 40));
  url.searchParams.set("groupby", "artist_id");
  url.searchParams.set("boost", "popularity_month");
  url.searchParams.set("durationbetween", "120_600");
  return url;
}

export function parseJamendoTracks(value: unknown): ImportedTrack[] {
  const response = jamendoResponseSchema.parse(value);
  if (response.headers.status.toLowerCase() !== "success") throw new ServiceError("JAMENDO_FAILURE", "Jamendo rejected the request.", 502, true);
  return response.results.flatMap((track) => {
    const stream = new URL(track.audio);
    const licenseUrl = creativeCommonsUrl(track.license_ccurl);
    if (stream.protocol !== "https:" || !licenseUrl) return [];
    if (track.duration < 120 || track.duration > 600) return [];
    const code = licenseCode(licenseUrl);
    const tagSource = track.musicinfo?.tags ?? track.tags;
    const tags = [...new Set([...(tagSource?.genres ?? []), ...(tagSource?.instruments ?? []), ...(tagSource?.vartags ?? [])])].slice(0, 30);
    return [{
      providerId: track.id,
      title: track.name,
      artistId: track.artist_id,
      artistName: track.artist_name,
      albumId: track.album_id ?? null,
      albumName: track.album_name ?? null,
      durationSec: track.duration,
      streamUrl: track.audio,
      artworkUrl: track.image ?? null,
      sourceUrl: track.shareurl,
      licenseUrl,
      licenseCode: code,
      creditLine: `${track.name} — ${track.artist_name} · ${code} · via Jamendo`,
      tags,
      popularity: track.popularity_total ? Math.min(1, Math.log10(track.popularity_total + 1) / 6) : null,
      active: false,
      rightsCheckedAt: new Date(),
      metadata: { releasedate: track.releasedate ?? null, audiodownloadPresent: Boolean(track.audiodownload) },
    }];
  });
}

export class JamendoProvider {
  async tracksByIds(providerIds: string[]): Promise<ImportedTrack[]> {
    const clientId = getEnv().JAMENDO_CLIENT_ID;
    if (!clientId) throw new ServiceError("JAMENDO_NOT_CONFIGURED", "Jamendo client ID is not configured.", 503);
    const url = new URL("https://api.jamendo.com/v3.0/tracks/");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("format", "json");
    url.searchParams.set("audioformat", "mp32");
    url.searchParams.set("include", "licenses musicinfo");
    url.searchParams.set("id", providerIds.join("+"));
    return parseJamendoTracks(await fetchProviderJson(url, jamendoResponseSchema));
  }

  async search(query: string, limit = 50): Promise<ImportedTrack[]> {
    const clientId = getEnv().JAMENDO_CLIENT_ID;
    if (!clientId) throw new ServiceError("JAMENDO_NOT_CONFIGURED", "Jamendo client ID is not configured.", 503);
    const url = new URL("https://api.jamendo.com/v3.0/tracks/");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("format", "json");
    url.searchParams.set("audioformat", "mp32");
    url.searchParams.set("include", "licenses musicinfo");
    url.searchParams.set("limit", String(Math.min(100, limit)));
    url.searchParams.set("search", query.slice(0, 100));
    return parseJamendoTracks(await fetchProviderJson(url, jamendoResponseSchema));
  }

  async featuredMix(limit = 48): Promise<ImportedTrack[]> {
    const clientId = getEnv().JAMENDO_CLIENT_ID;
    if (!clientId) throw new ServiceError("JAMENDO_NOT_CONFIGURED", "Jamendo client ID is not configured.", 503);
    const boundedLimit = Math.min(100, Math.max(8, Math.floor(limit)));
    const perGenre = Math.ceil(boundedLimit / jamendoFeaturedGenres.length);
    const results = await Promise.allSettled(
      jamendoFeaturedGenres.map(async (genre) => ({
        genre,
        tracks: parseJamendoTracks(await fetchProviderJson(buildJamendoFeaturedUrl(clientId, genre, perGenre), jamendoResponseSchema)),
      })),
    );
    const successful = results.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
    if (successful.length === 0) {
      const firstFailure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
      throw firstFailure?.reason ?? new ServiceError("JAMENDO_FAILURE", "Jamendo returned no featured tracks.", 502, true);
    }
    const seenTracks = new Set<string>();
    const seenArtists = new Set<string>();
    const mix: ImportedTrack[] = [];
    for (const result of successful) {
      for (const track of result.tracks) {
        if (seenTracks.has(track.providerId) || seenArtists.has(track.artistId)) continue;
        seenTracks.add(track.providerId);
        seenArtists.add(track.artistId);
        mix.push({
          ...track,
          tags: [...new Set([...track.tags, result.genre])].slice(0, 30),
          metadata: { ...track.metadata, discovery: "featured_mix", discoveryGenre: result.genre },
          active: false,
        });
      }
    }
    return mix.slice(0, boundedLimit);
  }
}

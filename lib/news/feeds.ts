import "server-only";

import { Prisma, type NewsFeed as DbNewsFeed } from "@/generated/prisma/client";
import { ServiceError } from "@/lib/api/errors";
import { getPrisma } from "@/lib/db/client";
import { adminNewsFeedCreateSchema } from "@/lib/domain/schemas";
import { getEnv, isDemoMode } from "@/lib/env";
import { assertPublicNewsFeedUrl, normalizeNewsFeedUrl } from "@/lib/news/feed-security";
import type { NewsFeedSummary } from "@/lib/news/types";

type NewsFeedInput = { publisher: string; url: string; quality: number; active: boolean };

const mapNewsFeed = (feed: DbNewsFeed): NewsFeedSummary => ({
  id: feed.id,
  publisher: feed.publisher,
  url: feed.url,
  quality: feed.quality.toNumber(),
  active: feed.active,
  lastAttemptAt: feed.lastAttemptAt?.toISOString() ?? null,
  lastSuccessAt: feed.lastSuccessAt?.toISOString() ?? null,
  lastError: feed.lastError,
  lastImportedCount: feed.lastImportedCount,
  createdAt: feed.createdAt.toISOString(),
  updatedAt: feed.updatedAt.toISOString(),
});

export function parseBootstrapNewsFeeds(value: string): NewsFeedInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new ServiceError("INVALID_NEWS_FEEDS", "NEWS_FEEDS_JSON must contain valid JSON.", 500);
  }
  if (!Array.isArray(parsed) || parsed.length > 50) {
    throw new ServiceError("INVALID_NEWS_FEEDS", "NEWS_FEEDS_JSON must contain at most 50 feeds.", 500);
  }
  return parsed.map((input) => {
    const feed = adminNewsFeedCreateSchema.parse(input);
    return { ...feed, url: normalizeNewsFeedUrl(feed.url) };
  });
}

export async function ensureNewsFeedRegistry(tx: Prisma.TransactionClient, dryRun: boolean) {
  const stored = await tx.newsFeed.findMany({ orderBy: [{ active: "desc" }, { publisher: "asc" }] });
  if (stored.length > 0) return stored;
  const bootstrap = parseBootstrapNewsFeeds(getEnv().NEWS_FEEDS_JSON);
  if (dryRun || bootstrap.length === 0) return bootstrap.map((feed, index) => ({ ...feed, id: `bootstrap-${index}` }));
  await tx.newsFeed.createMany({ data: bootstrap, skipDuplicates: true });
  return tx.newsFeed.findMany({ orderBy: [{ active: "desc" }, { publisher: "asc" }] });
}

declare global {
  var __signalDemoNewsFeeds: NewsFeedSummary[] | undefined;
}

function demoNewsFeedRegistry() {
  if (globalThis.__signalDemoNewsFeeds) return globalThis.__signalDemoNewsFeeds;
  const feeds = parseBootstrapNewsFeeds(getEnv().NEWS_FEEDS_JSON).map((feed) => {
    const now = new Date().toISOString();
    return {
      ...feed,
      id: crypto.randomUUID(),
      lastAttemptAt: null,
      lastSuccessAt: null,
      lastError: null,
      lastImportedCount: 0,
      createdAt: now,
      updatedAt: now,
    };
  });
  if (process.env.NODE_ENV !== "production") globalThis.__signalDemoNewsFeeds = feeds;
  return feeds;
}

export async function listAdminNewsFeeds(): Promise<NewsFeedSummary[]> {
  if (isDemoMode()) return structuredClone(demoNewsFeedRegistry());
  const rows = await getPrisma().newsFeed.findMany({ orderBy: [{ active: "desc" }, { publisher: "asc" }] });
  return rows.map(mapNewsFeed);
}

export async function createAdminNewsFeed(input: NewsFeedInput): Promise<NewsFeedSummary> {
  const url = isDemoMode() ? normalizeNewsFeedUrl(input.url) : await assertPublicNewsFeedUrl(input.url);
  if (isDemoMode()) {
    const feeds = demoNewsFeedRegistry();
    if (feeds.some((feed) => feed.url === url)) throw new ServiceError("FEED_EXISTS", "News feed URL already exists.", 409);
    const now = new Date().toISOString();
    const feed = { ...input, url, id: crypto.randomUUID(), lastAttemptAt: null, lastSuccessAt: null, lastError: null, lastImportedCount: 0, createdAt: now, updatedAt: now };
    feeds.push(feed);
    return structuredClone(feed);
  }
  try {
    return mapNewsFeed(await getPrisma().newsFeed.create({ data: { ...input, url } }));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ServiceError("FEED_EXISTS", "News feed URL already exists.", 409);
    }
    throw error;
  }
}

export async function updateAdminNewsFeed(id: string, input: Partial<NewsFeedInput>): Promise<NewsFeedSummary> {
  const patch = { ...input };
  if (input.url) patch.url = isDemoMode() ? normalizeNewsFeedUrl(input.url) : await assertPublicNewsFeedUrl(input.url);
  if (isDemoMode()) {
    const feeds = demoNewsFeedRegistry();
    const index = feeds.findIndex((feed) => feed.id === id);
    if (index < 0) throw new ServiceError("FEED_NOT_FOUND", "News feed not found.", 404);
    if (patch.url && feeds.some((feed) => feed.id !== id && feed.url === patch.url)) {
      throw new ServiceError("FEED_EXISTS", "News feed URL already exists.", 409);
    }
    feeds[index] = { ...feeds[index]!, ...patch, updatedAt: new Date().toISOString() };
    return structuredClone(feeds[index]!);
  }
  try {
    return mapNewsFeed(await getPrisma().newsFeed.update({ where: { id }, data: patch }));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      throw new ServiceError("FEED_NOT_FOUND", "News feed not found.", 404);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ServiceError("FEED_EXISTS", "News feed URL already exists.", 409);
    }
    throw error;
  }
}

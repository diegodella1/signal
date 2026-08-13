import "server-only";

import { createHash } from "node:crypto";
import Parser from "rss-parser";
import type { Prisma } from "@/generated/prisma/client";
import type { JobHandler } from "@/lib/jobs/types";
import { assertPublicNewsFeedUrl, readBoundedNewsFeed } from "@/lib/news/feed-security";
import { ensureNewsFeedRegistry } from "@/lib/news/feeds";

const parser = new Parser({ timeout: 12_000, headers: { "User-Agent": "SIGNAL/0.1 RSS reader" } });
const trackingKeys = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"]);

function digest(value: string) { return createHash("sha256").update(value).digest("hex"); }
function canonicalize(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("News feed entries must use HTTPS.");
  for (const key of [...url.searchParams.keys()]) if (trackingKeys.has(key.toLowerCase())) url.searchParams.delete(key);
  url.hash = "";
  return url.toString();
}
export function normalizedTitleTokens(title: string) {
  return [...new Set(title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((word) => word.length > 2 && !["the", "and", "for", "with", "from", "that", "this"].includes(word)))];
}
export function titleSimilarity(left: string, right: string) {
  const a = new Set(normalizedTitleTokens(left));
  const b = new Set(normalizedTitleTokens(right));
  if (!a.size || !b.size) return 0;
  const intersection = [...a].filter((token) => b.has(token)).length;
  return intersection / (a.size + b.size - intersection);
}
function fingerprint(title: string) {
  return digest(normalizedTitleTokens(title).sort().join(" ")).slice(0, 32);
}

export const ingestNews: JobHandler = async ({ tx, dryRun, batchSize, now }) => {
  const registry = await ensureNewsFeedRegistry(tx, dryRun);
  const feeds = registry.filter((feed) => feed.active);
  const limit = Math.min(batchSize || 100, 100);
  const perFeedLimit = feeds.length > 0 ? Math.max(1, Math.ceil(limit / feeds.length)) : limit;
  let scanned = 0;
  let imported = 0;
  let succeeded = 0;
  let failed = 0;
  let firstError: unknown;
  const knownClusters = dryRun
    ? []
    : await tx.newsCluster.findMany({ where: { createdAt: { gt: new Date(now.getTime() - 72 * 60 * 60 * 1_000) } }, select: { id: true, fingerprint: true, title: true }, take: 500 });
  for (const config of feeds) {
    if (scanned >= limit) break;
    const quality = typeof config.quality === "number" ? config.quality : config.quality.toNumber();
    let feedScanned = 0;
    let feedImported = 0;
    if (!dryRun) await tx.newsFeed.update({ where: { id: config.id }, data: { lastAttemptAt: now } });
    try {
      const feedUrl = await assertPublicNewsFeedUrl(config.url);
      const response = await fetch(feedUrl, { signal: AbortSignal.timeout(12_000), redirect: "error", headers: { "User-Agent": "SIGNAL/0.1 RSS reader" }, cache: "no-store" });
      if (!response.ok) throw new Error(`Feed ${config.publisher} returned ${response.status}.`);
      const feed = await parser.parseString(await readBoundedNewsFeed(response));
      for (const item of feed.items) {
        if (scanned >= limit || feedScanned >= perFeedLimit) break;
        scanned += 1;
        feedScanned += 1;
        if (!item.title || !item.link) continue;
        let canonicalUrl: string;
        try { canonicalUrl = canonicalize(item.link); } catch { continue; }
        const excerpt = (item.contentSnippet ?? item.summary ?? "").replace(/\s+/g, " ").trim().slice(0, 1_000);
        if (dryRun) { imported += 1; feedImported += 1; continue; }
        const document = await tx.sourceDocument.upsert({
          where: { canonicalUrl },
          create: { newsFeedId: config.id, canonicalUrl, publisher: config.publisher, title: item.title.trim().slice(0, 500), publishedAt: item.isoDate ? new Date(item.isoDate) : null, retrievedAt: now, sourceType: "RSS", excerpt, contentHash: digest(`${item.title}\n${excerpt}`), metadata: { feedUrl: config.url, quality } as Prisma.InputJsonValue },
          update: { newsFeedId: config.id, publisher: config.publisher, retrievedAt: now, excerpt, contentHash: digest(`${item.title}\n${excerpt}`), metadata: { feedUrl: config.url, quality } as Prisma.InputJsonValue },
        });
        const fp = fingerprint(item.title);
        const near = knownClusters
          .map((candidate) => ({ candidate, similarity: candidate.fingerprint === fp ? 1 : titleSimilarity(candidate.title, item.title!) }))
          .sort((left, right) => right.similarity - left.similarity)[0];
        const cluster = near && near.similarity >= 0.58
          ? await tx.newsCluster.update({ where: { id: near.candidate.id }, data: { updatedAt: now } })
          : await tx.newsCluster.upsert({ where: { fingerprint: fp }, create: { fingerprint: fp, title: item.title.trim().slice(0, 500), score: Math.min(1, quality * 0.6 + 0.25), confidence: quality, factPacket: { headline: item.title, excerpt, publisher: config.publisher, canonicalUrl } as Prisma.InputJsonValue }, update: { updatedAt: now } });
        if (!knownClusters.some((candidate) => candidate.id === cluster.id)) knownClusters.push({ id: cluster.id, fingerprint: cluster.fingerprint, title: cluster.title });
        await tx.newsClusterDocument.upsert({ where: { clusterId_documentId: { clusterId: cluster.id, documentId: document.id } }, create: { clusterId: cluster.id, documentId: document.id, similarity: near?.similarity ?? 1 }, update: { similarity: near?.similarity ?? 1 } });
        const clusteredSources = await tx.newsClusterDocument.findMany({ where: { clusterId: cluster.id }, select: { document: { select: { publisher: true } } } });
        const independentSources = new Set(clusteredSources.map((row) => row.document.publisher)).size;
        await tx.newsCluster.update({
          where: { id: cluster.id },
          data: {
            score: Math.min(1, quality * 0.6 + 0.25 + Math.min(0.15, (independentSources - 1) * 0.075)),
            confidence: Math.min(1, quality + Math.min(0.08, (independentSources - 1) * 0.04)),
          },
        });
        imported += 1;
        feedImported += 1;
      }
      if (!dryRun) await tx.newsFeed.update({ where: { id: config.id }, data: { lastSuccessAt: now, lastError: null, lastImportedCount: feedImported } });
      succeeded += 1;
    } catch (error) {
      failed += 1;
      firstError ??= error;
      if (!dryRun) await tx.newsFeed.update({ where: { id: config.id }, data: { lastError: String(error).slice(0, 2_000), lastImportedCount: 0 } });
    }
  }
  if (feeds.length > 0 && succeeded === 0 && firstError) throw firstError;
  return { feeds: feeds.length, succeeded, failed, scanned, imported, dryRun };
};

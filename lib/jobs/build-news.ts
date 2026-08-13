import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { getEnv } from "@/lib/env";
import type { JobHandler } from "@/lib/jobs/types";
import { OpenAiEditorialModel } from "@/lib/providers/openai-editorial";
import { getStationSettings } from "@/lib/station/settings";

export const buildNews: JobHandler = async ({ tx, dryRun, batchSize, now }) => {
  const clusters = await tx.newsCluster.findMany({
    where: { status: "CANDIDATE", score: { gte: 0.74 } }, include: { documents: { include: { document: true } } }, orderBy: [{ score: "desc" }, { createdAt: "asc" }], take: Math.min(batchSize || 5, 5),
  });
  if (dryRun || clusters.length === 0) return { candidates: clusters.length, generated: 0, rejected: 0, dryRun, skipped: null };
  if (!getEnv().OPENAI_API_KEY) {
    return { candidates: clusters.length, generated: 0, rejected: 0, dryRun, skipped: "OPENAI_API_KEY_NOT_CONFIGURED" };
  }
  const settings = await getStationSettings();
  const model = new OpenAiEditorialModel(settings.editorialModel);
  let generated = 0;
  let rejected = 0;
  for (const cluster of clusters) {
    const sources = cluster.documents.map(({ document }) => ({ id: document.id, title: document.title, publisher: document.publisher, url: document.canonicalUrl, publishedAt: document.publishedAt?.toISOString() ?? null, excerpt: document.excerpt }));
    if (!sources.length) continue;
    const inputHash = Buffer.from(JSON.stringify(sources)).toString("base64url").slice(0, 120);
    try {
      const draft = await model.generate(settings.newsWriterPrompt, { currentUtc: now.toISOString(), sources });
      const verified = await model.verify(settings.newsVerifierPrompt, draft, sources);
      const publishable = verified.confidence >= 0.85 && (verified.sensitivity !== "HIGH" || sources.length >= 2);
      const item = await tx.editorialItem.create({
        data: {
          kind: "NEWS", clusterId: cluster.id, status: publishable ? "REVIEW" : "REJECTED", title: verified.title,
          dek: verified.dek, radioScript: verified.radioScript, webBodyMd: verified.webBodyMd, topics: verified.topics,
          entities: verified.entities, places: verified.places, score: cluster.score, scoreComponents: { cluster: Number(cluster.score) },
          confidence: verified.confidence, sensitivity: verified.sensitivity, validFrom: now, expiresAt: new Date(now.getTime() + 36 * 60 * 60 * 1_000),
          sourceClaims: verified.claims as Prisma.InputJsonValue,
          sources: { create: cluster.documents.map(({ documentId }) => ({ sourceDocumentId: documentId })) },
        },
      });
      await tx.editorialGenerationRun.create({ data: { editorialItemId: item.id, stage: "WRITE_VERIFY", model: settings.editorialModel, promptVersion: `news-v${settings.editorialPromptVersion}`, inputHash, output: verified as Prisma.InputJsonValue, status: publishable ? "SUCCEEDED" : "REJECTED" } });
      await tx.newsCluster.update({ where: { id: cluster.id }, data: { status: publishable ? "BUILT" : "REJECTED" } });
      if (publishable) generated += 1; else rejected += 1;
    } catch (error) {
      await tx.editorialGenerationRun.create({ data: { stage: "WRITE_VERIFY", model: settings.editorialModel, promptVersion: `news-v${settings.editorialPromptVersion}`, inputHash, status: "FAILED", error: String(error).slice(0, 2_000) } });
      throw error;
    }
  }
  return { candidates: clusters.length, generated, rejected, dryRun, skipped: null };
};

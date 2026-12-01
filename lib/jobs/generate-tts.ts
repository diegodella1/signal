import "server-only";

import { createHash } from "node:crypto";
import { normalizeSpeechMp3, probeAudioDurationMs } from "@/lib/audio/normalize";
import { getEditorialPublicationBlocker } from "@/lib/editorial/publication";
import { getEnv } from "@/lib/env";
import type { JobHandler } from "@/lib/jobs/types";
import { OpenAiTtsProvider } from "@/lib/providers/openai-tts";
import { getStationSettings } from "@/lib/station/settings";
import { ensureAudioBucket, uploadAudio } from "@/lib/storage/audio";

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

export const generateTts: JobHandler = async ({ tx, dryRun, batchSize, targetId, now }) => {
  const limit = Math.min(batchSize || 10, 10);
  const settings = await getStationSettings();
  const items = await tx.editorialItem.findMany({
    where: {
      status: "APPROVED",
      id: targetId,
      ...(settings.newsAutomationEnabled
        ? { OR: [{ audioAssets: { none: {} } }, { kind: "NEWS" as const }] }
        : { audioAssets: { none: {} } }),
    },
    include: {
      audioAssets: { orderBy: { createdAt: "desc" }, take: 1 },
      sources: { include: { sourceDocument: true } },
    },
    orderBy: [{ score: "desc" }, { createdAt: "asc" }],
    take: limit,
  });
  if (dryRun || items.length === 0) return { candidates: items.length, generated: 0, published: 0, retained: 0, failed: 0, skipped: 0, dryRun, skipReason: null };
  const needsSynthesis = items.some((item) => item.audioAssets.length === 0);
  const openAiConfigured = Boolean(getEnv().OPENAI_API_KEY);
  if (needsSynthesis && openAiConfigured) {
    await ensureAudioBucket();
  }
  const provider = needsSynthesis && openAiConfigured ? new OpenAiTtsProvider(settings) : null;
  let generated = 0;
  let failed = 0;
  let published = 0;
  let retained = 0;
  let skipped = 0;
  for (const item of items) {
    const autoPublish = settings.newsAutomationEnabled && item.kind === "NEWS";
    if (autoPublish) {
      const blocker = getEditorialPublicationBlocker({
        audioAssetCount: 1,
        confidence: item.confidence.toNumber(),
        sensitivity: item.sensitivity,
        sourceClaims: item.sourceClaims,
        sourceUrls: item.sources.map(({ sourceDocument }) => sourceDocument.canonicalUrl),
        sourcePublishers: item.sources.map(({ sourceDocument }) => sourceDocument.publisher),
      });
      if (blocker) {
        await tx.editorialItem.update({ where: { id: item.id }, data: { status: "REVIEW" } });
        retained += 1;
        continue;
      }
    }
    if (item.audioAssets.length > 0) {
      if (autoPublish) {
        await tx.editorialItem.update({
          where: { id: item.id },
          data: { status: "PUBLISHED", publishedAt: now, reviewedAt: item.reviewedAt ?? now, reviewedBy: item.reviewedBy ?? "automation" },
        });
        published += 1;
      }
      continue;
    }
    if (!provider) {
      skipped += 1;
      continue;
    }
    const estimatedSec = item.radioScript.trim().split(/\s+/).length / 2;
    if (estimatedSec > 65) {
      await tx.editorialItem.update({ where: { id: item.id }, data: { status: "TTS_FAILED" } });
      failed += 1;
      continue;
    }
    let assetCreated = false;
    try {
      const speech = await provider.synthesize(item.radioScript);
      const normalized = await normalizeSpeechMp3(speech.bytes);
      const durationMs = await probeAudioDurationMs(normalized);
      if (durationMs > 65_000) throw new Error("Normalized speech exceeds 65 seconds.");
      const checksum = digest(`${item.id}\0${speech.model}\0${speech.voice}\0${settings.ttsInstructionsVersion}\0${item.version}\0${digest(normalized)}`);
      const existing = await tx.audioAsset.findUnique({ where: { checksum } });
      if (existing) {
        assetCreated = true;
      } else {
        const storagePath = `editorial/${item.id}/${checksum}.mp3`;
        await uploadAudio(storagePath, normalized);
        await tx.audioAsset.create({
          data: { editorialItemId: item.id, storagePath, mimeType: "audio/mpeg", durationMs, checksum, model: speech.model, voice: speech.voice, instructionsVersion: `admin-v${settings.ttsInstructionsVersion}`, scriptVersion: item.version, loudnessLufs: -19 },
        });
        assetCreated = true;
      }
      if (autoPublish) {
        await tx.editorialItem.update({
          where: { id: item.id },
          data: { status: "PUBLISHED", publishedAt: now, reviewedAt: item.reviewedAt ?? now, reviewedBy: item.reviewedBy ?? "automation" },
        });
        published += 1;
      }
      generated += 1;
    } catch (error) {
      console.error(JSON.stringify({ level: "error", code: "TTS_ITEM_FAILED", editorialItemId: item.id, error: String(error) }));
      await tx.editorialItem.update({ where: { id: item.id }, data: { status: assetCreated ? "APPROVED" : "TTS_FAILED" } });
      failed += 1;
    }
  }
  return { candidates: items.length, generated, published, retained, failed, dryRun, skipped, skipReason: skipped > 0 ? "OPENAI_API_KEY_NOT_CONFIGURED" : null };
};

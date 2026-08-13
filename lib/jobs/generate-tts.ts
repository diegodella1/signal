import "server-only";

import { createHash } from "node:crypto";
import { normalizeSpeechMp3, probeAudioDurationMs } from "@/lib/audio/normalize";
import { getEnv } from "@/lib/env";
import type { JobHandler } from "@/lib/jobs/types";
import { OpenAiTtsProvider } from "@/lib/providers/openai-tts";
import { getStationSettings } from "@/lib/station/settings";
import { ensureAudioBucket, uploadAudio } from "@/lib/storage/audio";

const digest = (value: string | Uint8Array) => createHash("sha256").update(value).digest("hex");

export const generateTts: JobHandler = async ({ tx, dryRun, batchSize }) => {
  const limit = Math.min(batchSize || 10, 10);
  const items = await tx.editorialItem.findMany({
    where: { status: "APPROVED", audioAssets: { none: {} } },
    orderBy: [{ score: "desc" }, { createdAt: "asc" }],
    take: limit,
  });
  if (dryRun || items.length === 0) return { candidates: items.length, generated: 0, failed: 0, dryRun, skipped: null };
  if (!getEnv().OPENAI_API_KEY) {
    return { candidates: items.length, generated: 0, failed: 0, dryRun, skipped: "OPENAI_API_KEY_NOT_CONFIGURED" };
  }
  await ensureAudioBucket();
  const settings = await getStationSettings();
  const provider = new OpenAiTtsProvider(settings);
  let generated = 0;
  let failed = 0;
  for (const item of items) {
    const estimatedSec = item.radioScript.trim().split(/\s+/).length / 2;
    if (estimatedSec > 65) {
      await tx.editorialItem.update({ where: { id: item.id }, data: { status: "TTS_FAILED" } });
      failed += 1;
      continue;
    }
    try {
      const speech = await provider.synthesize(item.radioScript);
      const normalized = await normalizeSpeechMp3(speech.bytes);
      const durationMs = await probeAudioDurationMs(normalized);
      if (durationMs > 65_000) throw new Error("Normalized speech exceeds 65 seconds.");
      const checksum = digest(`${speech.model}\0${speech.voice}\0${settings.ttsInstructionsVersion}\0${item.version}\0${digest(normalized)}`);
      const existing = await tx.audioAsset.findUnique({ where: { checksum } });
      if (existing) { generated += 1; continue; }
      const storagePath = `editorial/${item.id}/${checksum}.mp3`;
      await uploadAudio(storagePath, normalized);
      await tx.audioAsset.create({
        data: { editorialItemId: item.id, storagePath, mimeType: "audio/mpeg", durationMs, checksum, model: speech.model, voice: speech.voice, instructionsVersion: `admin-v${settings.ttsInstructionsVersion}`, scriptVersion: item.version, loudnessLufs: -19 },
      });
      generated += 1;
    } catch (error) {
      console.error(JSON.stringify({ level: "error", code: "TTS_ITEM_FAILED", editorialItemId: item.id, error: String(error) }));
      await tx.editorialItem.update({ where: { id: item.id }, data: { status: "TTS_FAILED" } });
      failed += 1;
    }
  }
  return { candidates: items.length, generated, failed, dryRun, skipped: null };
};

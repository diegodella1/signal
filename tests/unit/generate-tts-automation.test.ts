import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  synthesize: vi.fn(),
  normalize: vi.fn(),
  probe: vi.fn(),
  ensureBucket: vi.fn(),
  upload: vi.fn(),
}));

vi.mock("@/lib/env", () => ({ getEnv: () => ({ OPENAI_API_KEY: "test-key" }) }));
vi.mock("@/lib/station/settings", () => ({
  getStationSettings: () => Promise.resolve({
    newsAutomationEnabled: true,
    ttsModel: "gpt-audio-1.5",
    ttsVoice: "cedar",
    ttsFallbackModel: "tts-1-hd",
    ttsFallbackVoice: "nova",
    ttsInstructions: "Read calmly and exactly as written.",
    ttsInstructionsVersion: 2,
  }),
}));
vi.mock("@/lib/providers/openai-tts", () => ({
  OpenAiTtsProvider: class {
    synthesize = mocks.synthesize;
  },
}));
vi.mock("@/lib/audio/normalize", () => ({ normalizeSpeechMp3: mocks.normalize, probeAudioDurationMs: mocks.probe }));
vi.mock("@/lib/storage/audio", () => ({ ensureAudioBucket: mocks.ensureBucket, uploadAudio: mocks.upload }));

import { generateTts } from "@/lib/jobs/generate-tts";

function approvedItem(overrides: Record<string, unknown> = {}) {
  return {
    id: "20000000-0000-4000-8000-000000000001",
    kind: "NEWS",
    radioScript: "A fully sourced and measured update for listeners around the world.",
    version: 1,
    score: 0.9,
    createdAt: new Date("2026-08-13T10:00:00.000Z"),
    confidence: { toNumber: () => 0.93 },
    sensitivity: "LOW",
    sourceClaims: [{ text: "Verified.", sourceUrls: ["https://publisher.example/story"] }],
    reviewedAt: new Date("2026-08-13T10:00:00.000Z"),
    reviewedBy: "automation",
    audioAssets: [],
    sources: [{ sourceDocument: { canonicalUrl: "https://publisher.example/story" } }],
    ...overrides,
  };
}

function fakeTx(item: ReturnType<typeof approvedItem>) {
  return {
    editorialItem: { findMany: vi.fn().mockResolvedValue([item]), update: vi.fn().mockResolvedValue({}) },
    audioAsset: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.synthesize.mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]), mimeType: "audio/mpeg", model: "gpt-audio-1.5", voice: "cedar" });
  mocks.normalize.mockResolvedValue(new Uint8Array([4, 5, 6]));
  mocks.probe.mockResolvedValue(30_000);
});

describe("TTS news automation", () => {
  it("generates cached speech and publishes an eligible approved item", async () => {
    const tx = fakeTx(approvedItem());
    const result = await generateTts({ tx: tx as never, dryRun: false, now: new Date("2026-08-13T10:10:00.000Z"), batchSize: 10 });

    expect(mocks.synthesize).toHaveBeenCalledOnce();
    expect(tx.audioAsset.create).toHaveBeenCalledOnce();
    expect(tx.editorialItem.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "PUBLISHED" }) }));
    expect(result).toMatchObject({ generated: 1, published: 1, failed: 0 });
  });

  it("returns a high-sensitivity item with insufficient corroboration to review", async () => {
    const tx = fakeTx(approvedItem({ sensitivity: "HIGH" }));
    const result = await generateTts({ tx: tx as never, dryRun: false, now: new Date("2026-08-13T10:10:00.000Z"), batchSize: 10 });

    expect(mocks.synthesize).not.toHaveBeenCalled();
    expect(tx.editorialItem.update).toHaveBeenCalledWith({ where: { id: expect.any(String) }, data: { status: "REVIEW" } });
    expect(result).toMatchObject({ retained: 1, published: 0 });
  });
});

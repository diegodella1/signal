import { z } from "zod";

export const newsModeSchema = z.enum(["LESS", "BALANCED", "MORE"]);
export const uuidSchema = z.uuid();
const modelIdSchema = z.string().trim().min(2).max(100).regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, "Invalid model ID.");
const voiceSchema = z.enum(["alloy", "ash", "ballad", "coral", "echo", "sage", "shimmer", "verse", "marin", "cedar", "nova", "onyx", "fable"]);

export const createSessionSchema = z.object({}).strict();
export const stationSettingsUpdateSchema = z.object({
  newsMode: newsModeSchema.optional(),
  newsAutomationEnabled: z.boolean().optional(),
  operationsPaused: z.boolean().optional(),
  editorialProfile: z.string().trim().min(80).max(8_000).optional(),
  editorialModel: modelIdSchema.optional(),
  newsWriterPrompt: z.string().trim().min(80).max(8_000).optional(),
  newsVerifierPrompt: z.string().trim().min(80).max(8_000).optional(),
  ttsModel: modelIdSchema.optional(),
  ttsVoice: voiceSchema.optional(),
  ttsFallbackModel: modelIdSchema.optional(),
  ttsFallbackVoice: voiceSchema.optional(),
  ttsInstructions: z.string().trim().min(20).max(4_000).optional(),
}).strict().refine((input) => Object.keys(input).length > 0, "At least one setting is required.");

export const boundaryRequestSchema = z.object({
  boundaryEventId: uuidSchema,
  kind: z.enum(["track_ended", "editorial_ended"]),
  finishedObjectId: uuidSchema,
  finishedAt: z.iso.datetime({ offset: true }),
  queueRevision: z.number().int().nonnegative(),
  finishedDurationSec: z.number().int().positive().max(600).optional(),
});

export const analyticsEventSchema = z.object({
  sessionId: uuidSchema.optional(),
  name: z.enum([
    "landing_view",
    "play_start",
    "track_start",
    "track_error",
    "survival_30m",
    "mode_change",
    "editorial_heard",
    "signal_share",
    "signal_copy",
    "recovery",
  ]),
  objectId: z.string().max(128).optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).default({}),
  occurredAt: z.iso.datetime({ offset: true }),
});

export const adminTrackUpdateSchema = z
  .object({
    curatorRating: z.number().min(0).max(1).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
    energy: z.number().min(0).max(1).nullable().optional(),
    brightness: z.number().min(0).max(1).nullable().optional(),
    bpm: z.number().min(20).max(300).nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict();

export const adminTrackImportSchema = z
  .object({
    providerIds: z.array(z.string().trim().regex(/^\d+$/)).min(1).max(100),
    activate: z.boolean().default(false),
  })
  .strict();

export const adminTrackDiscoverySchema = z
  .object({ limit: z.number().int().min(8).max(100).default(48) })
  .strict();

const newsFeedFields = {
  publisher: z.string().trim().min(2).max(120),
  url: z.url().max(2_000),
  quality: z.number().min(0).max(1),
  active: z.boolean(),
};

export const adminNewsFeedCreateSchema = z
  .object({
    publisher: newsFeedFields.publisher,
    url: newsFeedFields.url,
    quality: newsFeedFields.quality.default(0.7),
    active: newsFeedFields.active.default(true),
  })
  .strict();

export const adminNewsFeedUpdateSchema = z
  .object({
    publisher: newsFeedFields.publisher.optional(),
    url: newsFeedFields.url.optional(),
    quality: newsFeedFields.quality.optional(),
    active: newsFeedFields.active.optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, "At least one feed field is required.");

export const adminVisualUpdateSchema = z
  .object({
    safeForDisplay: z.boolean().optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
    moodTags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    brightness: z.number().min(0).max(1).nullable().optional(),
    visualEnergy: z.number().min(0).max(1).nullable().optional(),
    density: z.number().min(0).max(1).nullable().optional(),
  })
  .strict();

export const adminEditorialUpdateSchema = z
  .object({
    title: z.string().trim().min(5).max(180).optional(),
    dek: z.string().trim().max(280).nullable().optional(),
    radioScript: z.string().trim().min(20).max(2_000).optional(),
    webBodyMd: z.string().trim().max(10_000).nullable().optional(),
    score: z.number().min(0).max(1).optional(),
    confidence: z.number().min(0).max(1).optional(),
    expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
  })
  .strict();

export const scheduleOrderSchema = z
  .object({ trackIds: z.array(uuidSchema).min(2).max(500) })
  .strict();

export const featureFlagUpdateSchema = z
  .object({ key: z.enum(["news", "culture", "analytics"]), enabled: z.boolean() })
  .strict();

export const loginSchema = z.object({
  password: z.string().min(12).max(256),
});

export const editorialStatusSchema = z.enum([
  "DRAFT",
  "REVIEW",
  "APPROVED",
  "PUBLISHED",
  "REJECTED",
  "EXPIRED",
  "TTS_FAILED",
]);

export const editorialActionSchema = z.object({
  action: z.enum(["verify", "approve", "reject", "generate_tts", "publish"]),
  reason: z.string().trim().max(500).optional(),
});

export const errorResponseSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    retryable: z.boolean(),
  }),
  requestId: z.string(),
});

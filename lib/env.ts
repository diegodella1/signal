import { z } from "zod";

const emptyAsUndefined = (value: unknown) => (value === "" ? undefined : value);

const optionalString = z.preprocess(emptyAsUndefined, z.string().min(1).optional());
const optionalUrl = z.preprocess(emptyAsUndefined, z.url().optional());

const booleanString = z
  .preprocess(emptyAsUndefined, z.enum(["true", "false"]).optional())
  .transform((value) => value === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://localhost:3000"),
  SIGNAL_DEMO_MODE: booleanString,
  DATABASE_URL: optionalString,
  DIRECT_URL: optionalString,
  SUPABASE_URL: optionalUrl,
  SUPABASE_INTERNAL_URL: optionalUrl,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  SUPABASE_TTS_BUCKET: z.string().default("signal-audio"),
  JAMENDO_CLIENT_ID: optionalString,
  OPENAI_API_KEY: optionalString,
  OPENAI_EDITORIAL_MODEL: z.string().default("gpt-4.1-mini-2025-04-14"),
  OPENAI_TTS_MODEL: z.string().default("gpt-audio-1.5"),
  OPENAI_TTS_FALLBACK_MODEL: z.string().default("tts-1-hd"),
  OPENAI_TTS_VOICE: z.string().default("cedar"),
  OPENAI_TTS_FALLBACK_VOICE: z.string().default("nova"),
  OPENAI_TTS_INSTRUCTIONS_VERSION: z.string().default("v2"),
  CRON_SECRET: z.preprocess(emptyAsUndefined, z.string().min(24).optional()),
  ADMIN_PASSWORD_HASH: z.preprocess(emptyAsUndefined, z.string().min(20).optional()),
  ADMIN_SESSION_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  NEWS_FEEDS_JSON: z.string().default("[]"),
  VISUAL_PROVIDERS: z.string().default("MET,AIC,NASA"),
  NEXT_PUBLIC_ANALYTICS_ENABLED: booleanString,
});

export type RuntimeEnv = z.infer<typeof envSchema>;

let cached: RuntimeEnv | undefined;

export function getEnv(): RuntimeEnv {
  cached ??= envSchema.parse(process.env);
  return cached;
}

export function isDemoMode() {
  const env = getEnv();
  return env.SIGNAL_DEMO_MODE || !env.DATABASE_URL;
}

export function assertProductionEnv() {
  const env = getEnv();
  if (env.NODE_ENV !== "production" || env.SIGNAL_DEMO_MODE) return env;
  const required = [
    "DATABASE_URL",
    "DIRECT_URL",
    "SUPABASE_URL",
    "SUPABASE_INTERNAL_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "JAMENDO_CLIENT_ID",
    "OPENAI_API_KEY",
    "CRON_SECRET",
    "ADMIN_PASSWORD_HASH",
  ] as const;
  const missing = required.filter((key) => !env[key]);
  if (missing.length > 0) throw new Error(`Missing production environment: ${missing.join(", ")}`);
  return env;
}

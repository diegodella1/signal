import "server-only";

import { createClient } from "@supabase/supabase-js";
import { ServiceError } from "@/lib/api/errors";
import { getEnv } from "@/lib/env";

export function audioStorage() {
  const env = getEnv();
  const url = env.SUPABASE_INTERNAL_URL ?? env.SUPABASE_URL;
  if (!url || !env.SUPABASE_SERVICE_ROLE_KEY) throw new ServiceError("STORAGE_NOT_CONFIGURED", "Audio storage is not configured.", 503);
  return createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function ensureAudioBucket() {
  const env = getEnv();
  const storage = audioStorage();
  const { data } = await storage.storage.getBucket(env.SUPABASE_TTS_BUCKET);
  if (data) return;
  const { error } = await storage.storage.createBucket(env.SUPABASE_TTS_BUCKET, { public: false, fileSizeLimit: 10 * 1024 * 1024, allowedMimeTypes: ["audio/mpeg"] });
  if (error && !error.message.toLowerCase().includes("already")) throw new ServiceError("STORAGE_BUCKET_FAILED", error.message, 502, true);
}

export async function uploadAudio(path: string, bytes: Uint8Array) {
  const env = getEnv();
  const storage = audioStorage();
  const { error } = await storage.storage.from(env.SUPABASE_TTS_BUCKET).upload(path, bytes, { contentType: "audio/mpeg", cacheControl: "31536000", upsert: false });
  if (error && !error.message.toLowerCase().includes("exist")) throw new ServiceError("STORAGE_UPLOAD_FAILED", error.message, 502, true);
}

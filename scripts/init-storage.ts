import "dotenv/config";
import { ensureAudioBucket } from "../lib/storage/audio";

await ensureAudioBucket();
console.info(JSON.stringify({ bucket: process.env.SUPABASE_TTS_BUCKET ?? "signal-audio", ready: true }));

import "server-only";

import OpenAI from "openai";
import { ServiceError } from "@/lib/api/errors";
import { getEnv } from "@/lib/env";
import type { SpeechResult, TtsProvider } from "@/lib/providers/types";
import type { StationSettings } from "@/lib/station/default-settings";

const verbatimGuard = "Read the supplied script verbatim. Do not add, remove, reorder, summarize, translate or paraphrase any words. Output only the spoken script.";

export function normalizeSpeechTranscript(value: string) {
  return value.normalize("NFKC").toLocaleLowerCase("en").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}

export function transcriptMatchesScript(script: string, transcript: string) {
  return normalizeSpeechTranscript(script) === normalizeSpeechTranscript(transcript);
}

export class OpenAiTtsProvider implements TtsProvider {
  private readonly client: OpenAI;
  constructor(private readonly settings: StationSettings) {
    const key = getEnv().OPENAI_API_KEY;
    if (!key) throw new ServiceError("OPENAI_NOT_CONFIGURED", "OpenAI is not configured.", 503);
    this.client = new OpenAI({ apiKey: key, timeout: 60_000, maxRetries: 2 });
  }

  async synthesize(script: string): Promise<SpeechResult> {
    const models = [...new Set([this.settings.ttsModel, this.settings.ttsFallbackModel])];
    let failure: unknown;
    for (const model of models) {
      try {
        if (model.startsWith("gpt-audio")) {
          const response = await this.client.chat.completions.create({
            model,
            modalities: ["text", "audio"],
            audio: { voice: this.settings.ttsVoice, format: "mp3" },
            messages: [
              { role: "system", content: `${this.settings.ttsInstructions}\n\n${verbatimGuard}` },
              { role: "user", content: script },
            ],
          });
          const audio = response.choices[0]?.message.audio;
          if (!audio?.data) throw new Error(`${model} returned no audio payload.`);
          if (!transcriptMatchesScript(script, audio.transcript)) throw new Error(`${model} changed the supplied script.`);
          const bytes = Uint8Array.from(Buffer.from(audio.data, "base64"));
          if (!bytes.byteLength) throw new Error(`${model} returned empty audio.`);
          return { bytes, mimeType: "audio/mpeg", model, voice: this.settings.ttsVoice };
        }
        const response = await this.client.audio.speech.create({
          model,
          voice: this.settings.ttsFallbackVoice,
          input: script,
          instructions: model.startsWith("gpt-") ? this.settings.ttsInstructions : undefined,
          response_format: "mp3",
        });
        return { bytes: new Uint8Array(await response.arrayBuffer()), mimeType: "audio/mpeg", model, voice: this.settings.ttsFallbackVoice };
      } catch (error) {
        failure = error;
      }
    }
    throw new ServiceError("TTS_GENERATION_FAILED", `Speech generation failed: ${String(failure)}`, 502, true);
  }
}

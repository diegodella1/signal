import "server-only";

import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { ServiceError } from "@/lib/api/errors";
import { getEnv } from "@/lib/env";
import type { EditorialDraft, EditorialModel, EditorialVerification } from "@/lib/providers/types";

const sourceUrlSchema = z.string().trim().min(8).max(2_000).refine((value) => {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}, "Source URL must be an absolute HTTP(S) URL.");

export const editorialDraftSchema = z.object({
  title: z.string().trim().min(5).max(180),
  dek: z.string().trim().min(5).max(280),
  radioScript: z.string().trim().min(40).max(2_000),
  webBodyMd: z.string().trim().min(20).max(10_000),
  topics: z.array(z.string().trim().min(1).max(60)).min(1).max(12),
  entities: z.array(z.string().trim().min(1).max(100)).max(20),
  places: z.array(z.string().trim().min(1).max(100)).max(12),
  claims: z.array(z.object({ text: z.string().trim().min(5).max(500), sourceUrls: z.array(sourceUrlSchema).min(1).max(5) })).min(1).max(12),
  confidence: z.number().min(0).max(1),
  sensitivity: z.enum(["LOW", "MEDIUM", "HIGH"]),
}).strict();

export const editorialVerificationSchema = editorialDraftSchema.extend({
  profileFit: z.boolean(),
  profileReason: z.string().trim().min(10).max(500),
}).strict();

export function parseEditorialDraft(value: unknown): EditorialDraft {
  return editorialDraftSchema.parse(value);
}

export function parseEditorialVerification(value: unknown): EditorialVerification {
  return editorialVerificationSchema.parse(value);
}

export class OpenAiEditorialModel implements EditorialModel {
  private readonly client: OpenAI;
  private readonly model: string;
  constructor(model?: string) {
    const env = getEnv();
    if (!env.OPENAI_API_KEY) throw new ServiceError("OPENAI_NOT_CONFIGURED", "OpenAI is not configured.", 503);
    this.client = new OpenAI({ apiKey: env.OPENAI_API_KEY, timeout: 45_000, maxRetries: 2 });
    this.model = model ?? env.OPENAI_EDITORIAL_MODEL;
  }

  private async complete<T>(system: string, input: unknown, schema: z.ZodType<T>, formatName: string): Promise<T> {
    const response = await this.client.responses.parse({
      model: this.model,
      instructions: system,
      input: JSON.stringify(input),
      text: { format: zodTextFormat(schema, formatName) },
    });
    try {
      if (!response.output_parsed) throw new Error("No parsed editorial output.");
      return schema.parse(response.output_parsed);
    } catch (error) {
      throw new ServiceError("EDITORIAL_MODEL_INVALID", `Editorial model returned invalid JSON: ${String(error)}`, 502, true);
    }
  }

  generate(system: string, input: Record<string, unknown>) {
    return this.complete(system, input, editorialDraftSchema, "signal_editorial_draft");
  }

  verify(system: string, draft: EditorialDraft, sources: Array<Record<string, unknown>>) {
    return this.complete(system, { draft, sources }, editorialVerificationSchema, "signal_editorial_verification");
  }
}

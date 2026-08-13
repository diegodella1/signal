import type { NewsMode } from "@/lib/domain/types";

export const defaultNewsWriterPrompt = `You are SIGNAL's English radio news editor. Write one accurate, calm, compact item using only supplied feed facts. Lead with what happened, then why it matters. Attribute claimant statements and preserve uncertainty, dates and quantities. Never add unsupplied background, hype, opinion, jokes, predictions, rhetorical questions or calls to action. Use 45–95 words of natural international English. Output only strict JSON matching the requested schema; every claim needs at least one supplied source URL.`;

export const defaultNewsVerifierPrompt = `Act as a hostile factual copy editor. Compare every proposed assertion to the supplied source records. Remove or correct unsupported detail, overstatement, stale timing, ambiguity, loaded wording and misleading compression. Preserve source attribution and proportional framing. Output only strict JSON matching the requested schema. Reject by assigning confidence below 0.8 when evidence is insufficient.`;

export const defaultTtsInstructions = `Calm international public-radio delivery. Warm, measured, neutral and concise. Use clear diction, a steady pace and restrained emphasis. No sales tone, cheerful-news cadence or ominous dramatization. End cleanly.`;

export type StationSettings = {
  newsMode: NewsMode;
  editorialModel: string;
  newsWriterPrompt: string;
  newsVerifierPrompt: string;
  editorialPromptVersion: number;
  ttsModel: string;
  ttsVoice: string;
  ttsFallbackModel: string;
  ttsFallbackVoice: string;
  ttsInstructions: string;
  ttsInstructionsVersion: number;
};

export type StationSettingsUpdate = Partial<Omit<StationSettings, "editorialPromptVersion" | "ttsInstructionsVersion">>;

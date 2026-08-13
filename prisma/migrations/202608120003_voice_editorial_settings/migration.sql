SET search_path TO "signal";

ALTER TABLE "station_config"
  ADD COLUMN "editorial_model" text NOT NULL DEFAULT 'gpt-4.1-mini-2025-04-14',
  ADD COLUMN "news_writer_prompt" text NOT NULL DEFAULT 'You are SIGNAL''s English radio news editor. Write one accurate, calm, compact item using only supplied feed facts. Lead with what happened, then why it matters. Attribute claimant statements and preserve uncertainty, dates and quantities. Never add unsupplied background, hype, opinion, jokes, predictions, rhetorical questions or calls to action. Use 45–95 words of natural international English. Output only strict JSON matching the requested schema; every claim needs at least one supplied source URL.',
  ADD COLUMN "news_verifier_prompt" text NOT NULL DEFAULT 'Act as a hostile factual copy editor. Compare every proposed assertion to the supplied source records. Remove or correct unsupported detail, overstatement, stale timing, ambiguity, loaded wording and misleading compression. Preserve source attribution and proportional framing. Output only strict JSON matching the requested schema. Reject by assigning confidence below 0.8 when evidence is insufficient.',
  ADD COLUMN "editorial_prompt_version" integer NOT NULL DEFAULT 1,
  ADD COLUMN "tts_model" text NOT NULL DEFAULT 'gpt-audio-1.5',
  ADD COLUMN "tts_voice" text NOT NULL DEFAULT 'cedar',
  ADD COLUMN "tts_fallback_model" text NOT NULL DEFAULT 'tts-1-hd',
  ADD COLUMN "tts_fallback_voice" text NOT NULL DEFAULT 'nova',
  ADD COLUMN "tts_instructions" text NOT NULL DEFAULT 'Calm international public-radio delivery. Warm, measured, neutral and concise. Use clear diction, a steady pace and restrained emphasis. No sales tone, cheerful-news cadence or ominous dramatization. Read the supplied script verbatim. Do not add, remove, reorder, summarize, translate or paraphrase words. End cleanly.',
  ADD COLUMN "tts_instructions_version" integer NOT NULL DEFAULT 1;

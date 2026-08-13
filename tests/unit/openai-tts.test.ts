import { describe, expect, it } from "vitest";
import { normalizeSpeechTranscript, transcriptMatchesScript } from "@/lib/providers/openai-tts";

describe("OpenAI speech transcript guard", () => {
  it("ignores punctuation, casing, and whitespace", () => {
    expect(normalizeSpeechTranscript("Hello, SIGNAL — today.\nNow.")).toBe("hello signal today now");
    expect(transcriptMatchesScript("Hello, SIGNAL — today.", "hello signal today")).toBe(true);
  });

  it("rejects added, removed, or paraphrased words", () => {
    expect(transcriptMatchesScript("The exhibition opens today.", "The new exhibition opens today.")).toBe(false);
    expect(transcriptMatchesScript("The exhibition opens today.", "The show starts today.")).toBe(false);
  });
});

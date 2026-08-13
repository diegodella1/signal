import { describe, expect, it } from "vitest";
import { getStationSettings, updateStationSettings } from "@/lib/station/settings";

describe("station settings", () => {
  it("versions editorial and voice changes independently", async () => {
    const before = await getStationSettings();
    const editorial = await updateStationSettings({
      newsWriterPrompt: `${before.newsWriterPrompt} Preserve a clear international dateline.`,
    });
    expect(editorial.editorialPromptVersion).toBe(before.editorialPromptVersion + 1);
    expect(editorial.ttsInstructionsVersion).toBe(before.ttsInstructionsVersion);

    const voice = await updateStationSettings({ ttsVoice: before.ttsVoice === "cedar" ? "marin" : "cedar" });
    expect(voice.ttsInstructionsVersion).toBe(before.ttsInstructionsVersion + 1);
    expect(voice.editorialPromptVersion).toBe(editorial.editorialPromptVersion);

    const profile = await updateStationSettings({ editorialProfile: `${before.editorialProfile} Prefer durable public relevance over novelty.` });
    expect(profile.editorialPromptVersion).toBe(editorial.editorialPromptVersion + 1);

    const automation = await updateStationSettings({ newsAutomationEnabled: !profile.newsAutomationEnabled });
    expect(automation.editorialPromptVersion).toBe(profile.editorialPromptVersion);
    expect(automation.newsAutomationEnabled).toBe(!profile.newsAutomationEnabled);

    const fullStop = await updateStationSettings({ operationsPaused: !automation.operationsPaused });
    expect(fullStop.operationsPaused).toBe(!automation.operationsPaused);
    expect(fullStop.editorialPromptVersion).toBe(automation.editorialPromptVersion);
    expect(fullStop.ttsInstructionsVersion).toBe(automation.ttsInstructionsVersion);

    await updateStationSettings({ operationsPaused: before.operationsPaused });
  });
});

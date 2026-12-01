import { describe, expect, it } from "vitest";
import { decideNewsBuildStatus } from "@/lib/editorial/automation";
import { claimsUseOnlyLinkedSources, getEditorialPublicationBlocker } from "@/lib/editorial/publication";

const sourcedClaims = [{ text: "A verified event happened.", sourceUrls: ["https://publisher.example/story"] }];

describe("automatic news gates", () => {
  it("approves only profile-fit, confident, non-high-sensitivity news when automation is enabled", () => {
    expect(decideNewsBuildStatus({ profileFit: true, confidence: 0.9, sensitivity: "LOW", automationEnabled: true })).toBe("APPROVED");
    expect(decideNewsBuildStatus({ profileFit: true, confidence: 0.84, sensitivity: "LOW", automationEnabled: true })).toBe("REVIEW");
    expect(decideNewsBuildStatus({ profileFit: true, confidence: 0.95, sensitivity: "HIGH", automationEnabled: true })).toBe("REVIEW");
    expect(decideNewsBuildStatus({ profileFit: true, confidence: 0.95, sensitivity: "LOW", automationEnabled: false })).toBe("REVIEW");
    expect(decideNewsBuildStatus({ profileFit: false, confidence: 0.95, sensitivity: "LOW", automationEnabled: true })).toBe("REJECTED");
  });

  it("requires audio, confidence and verified source coverage before publication", () => {
    expect(getEditorialPublicationBlocker({ audioAssetCount: 1, confidence: 0.9, sensitivity: "LOW", sourceClaims: sourcedClaims })).toBeNull();
    expect(getEditorialPublicationBlocker({ audioAssetCount: 0, confidence: 0.9, sensitivity: "LOW", sourceClaims: sourcedClaims })?.code).toBe("AUDIO_REQUIRED");
    expect(getEditorialPublicationBlocker({ audioAssetCount: 1, confidence: 0.8, sensitivity: "LOW", sourceClaims: sourcedClaims })?.code).toBe("CONFIDENCE_TOO_LOW");
    expect(getEditorialPublicationBlocker({ audioAssetCount: 1, confidence: 0.9, sensitivity: "LOW", sourceClaims: [] })?.code).toBe("SOURCES_REQUIRED");
    expect(getEditorialPublicationBlocker({ audioAssetCount: 1, confidence: 0.9, sensitivity: "HIGH", sourceClaims: sourcedClaims })?.code).toBe("CORROBORATION_REQUIRED");
    expect(getEditorialPublicationBlocker({ audioAssetCount: 1, confidence: 0.9, sensitivity: "HIGH", sourceClaims: [{ text: "Corroborated.", sourceUrls: ["https://one.example/story", "https://two.example/story"] }] })).toBeNull();
    expect(claimsUseOnlyLinkedSources(sourcedClaims, ["https://publisher.example/story"])).toBe(true);
    expect(claimsUseOnlyLinkedSources(sourcedClaims, ["https://different.example/story"])).toBe(false);
    expect(getEditorialPublicationBlocker({ audioAssetCount: 1, confidence: 0.9, sensitivity: "LOW", sourceClaims: sourcedClaims, sourceUrls: ["https://different.example/story"] })?.code).toBe("SOURCES_REQUIRED");
  });
});

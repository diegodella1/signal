import { describe, expect, it } from "vitest";
import { canActivateTrack, canDisplayVisual } from "@/lib/rights/gates";
import { getMockTrack, getMockVisual } from "../factories";

describe("rights gates", () => {
  const now = new Date("2026-08-12T12:00:00.000Z");

  it("rejects tracks with stale rights checks", () => {
    expect(
      canActivateTrack(getMockTrack({ rightsCheckedAt: "2026-06-01T00:00:00.000Z" }), now),
    ).toEqual({ allowed: false, reason: "RIGHTS_CHECK_STALE" });
  });

  it("rejects unknown visual rights even when marked safe", () => {
    expect(canDisplayVisual(getMockVisual({ rightsStatus: "UNKNOWN" }))).toEqual({
      allowed: false,
      reason: "RIGHTS_UNKNOWN",
    });
  });

  it("accepts reviewed public-domain visuals", () => {
    expect(canDisplayVisual(getMockVisual())).toEqual({ allowed: true });
  });
});

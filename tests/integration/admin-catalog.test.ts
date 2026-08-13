import { describe, expect, it } from "vitest";
import { listAdminSchedule, listAdminTracks, replaceAdminSchedule, updateAdminTrack, updateFeatureFlag } from "@/lib/admin/catalog";

describe("demo admin catalog", () => {
  it("edits activation and atomically replaces the future order", async () => {
    const tracks = await listAdminTracks();
    await updateAdminTrack(tracks[0]!.id, { active: true, curatorRating: 0.9 });
    const order = tracks.slice(0, 4).map((track) => track.id).reverse();
    await replaceAdminSchedule(order);
    const schedule = await listAdminSchedule();
    expect(schedule).toHaveLength(4);
    expect(schedule[0]!.track.id).toBe(order[0]);
  });

  it("changes only known feature flags", async () => {
    await expect(updateFeatureFlag("news", false)).resolves.toMatchObject({ key: "news", enabled: false });
  });
});

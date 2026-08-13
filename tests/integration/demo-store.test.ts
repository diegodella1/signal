import { describe, expect, it } from "vitest";
import { DemoStationStore } from "@/lib/demo/station-store";

describe("DemoStationStore boundary idempotency", () => {
  it("returns the exact prior decision for duplicate event IDs", () => {
    const store = new DemoStationStore(() => new Date("2026-08-12T11:00:00.000Z"), () => 0);
    const session = store.createSession("MORE");
    const event = {
      boundaryEventId: "70000000-0000-4000-8000-000000000001",
      kind: "track_ended" as const,
      finishedObjectId: "00000000-0000-4000-8000-000000000001",
      finishedAt: "2026-08-12T11:00:00.000Z",
      queueRevision: session.queueRevision,
      finishedDurationSec: 180,
    };

    const first = store.boundary(session.id, event);
    const duplicate = store.boundary(session.id, event);

    expect(duplicate).toEqual(first);
    expect(store.getSession(session.id)?.queueRevision).toBe(first.queueRevision);
  });

  it("mode changes only affect future decisions", () => {
    const store = new DemoStationStore(() => new Date("2026-08-12T11:00:00.000Z"), () => 0);
    const session = store.createSession("LESS");
    expect(store.updateMode(session.id, "MORE").newsMode).toBe("MORE");
  });

  it("rejects a stale queue revision without mutating session history", () => {
    const store = new DemoStationStore(() => new Date("2026-08-12T11:00:00.000Z"), () => 0);
    const session = store.createSession("BALANCED");
    expect(() => store.boundary(session.id, {
      boundaryEventId: "70000000-0000-4000-8000-000000000003",
      kind: "track_ended",
      finishedObjectId: "00000000-0000-4000-8000-000000000001",
      finishedAt: "2026-08-12T11:00:00.000Z",
      queueRevision: 9,
      finishedDurationSec: 180,
    })).toThrow("QUEUE_STALE");
    expect(store.getSession(session.id)?.recentEvents).toHaveLength(0);
  });
});

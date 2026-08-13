import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(() => {
    throw new Error("Full stop must short-circuit before opening a job run.");
  }),
  handler: vi.fn(),
}));

vi.mock("@/lib/env", () => ({
  getEnv: () => ({ DATABASE_URL: "postgresql://signal.test/signal" }),
  isDemoMode: () => false,
}));
vi.mock("@/lib/db/client", () => ({ getPrisma: mocks.getPrisma }));
vi.mock("@/lib/station/settings", () => ({
  getStationSettings: () => Promise.resolve({ operationsPaused: true }),
}));
vi.mock("@/lib/jobs/build-news", () => ({ buildNews: mocks.handler }));
vi.mock("@/lib/jobs/cleanup", () => ({ cleanup: mocks.handler }));
vi.mock("@/lib/jobs/generate-tts", () => ({ generateTts: mocks.handler }));
vi.mock("@/lib/jobs/ingest-news", () => ({ ingestNews: mocks.handler }));
vi.mock("@/lib/jobs/ingest-visuals", () => ({ ingestVisuals: mocks.handler }));
vi.mock("@/lib/jobs/refresh-schedule", () => ({ refreshSchedule: mocks.handler }));

import { runJob } from "@/lib/jobs/runner";
import { assertOperationsActive } from "@/lib/station/operations";

describe("operations full stop", () => {
  it("skips every job before creating a run or invoking a provider", async () => {
    await expect(runJob("build-news", { idempotencyKey: "full-stop:test", dryRun: false })).resolves.toEqual({
      jobName: "build-news",
      status: "SKIPPED",
      stats: { reason: "full_stop", dryRun: false },
    });
    expect(mocks.getPrisma).not.toHaveBeenCalled();
    expect(mocks.handler).not.toHaveBeenCalled();
  });

  it("rejects direct provider actions while stopped", async () => {
    await expect(assertOperationsActive()).rejects.toMatchObject({
      code: "FULL_STOP_ACTIVE",
      status: 423,
    });
  });
});

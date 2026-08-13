import { beforeEach, describe, expect, it, vi } from "vitest";

describe("cron authorization", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("CRON_SECRET", "a-secure-cron-secret-with-32-chars");
  });

  it("rejects missing bearer credentials", async () => {
    const { authorizeCron } = await import("@/lib/jobs/auth");
    expect(() => authorizeCron(new Request("https://signal.test/api/internal/cron/cleanup"))).toThrow("Cron authorization failed");
  });

  it("accepts the configured secret and creates stable cadence keys", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date("2026-08-12T10:04:00Z").getTime());
    const { authorizeCron, cronInput } = await import("@/lib/jobs/auth");
    const request = new Request("https://signal.test/api/internal/cron/ingest-news", { headers: { Authorization: "Bearer a-secure-cron-secret-with-32-chars" } });
    expect(() => authorizeCron(request)).not.toThrow();
    expect(cronInput(request, "ingest-news", 10).idempotencyKey).toBe("ingest-news:2977548");
  });
});

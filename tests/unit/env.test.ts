import { afterEach, describe, expect, it, vi } from "vitest";

describe("runtime environment", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("treats empty optional provider credentials as unconfigured", async () => {
    vi.stubEnv("JAMENDO_CLIENT_ID", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    const { getEnv } = await import("@/lib/env");

    expect(getEnv().JAMENDO_CLIENT_ID).toBeUndefined();
    expect(getEnv().OPENAI_API_KEY).toBeUndefined();
  });
});

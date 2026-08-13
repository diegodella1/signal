import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword, hashOpaqueToken } from "@/lib/auth/crypto";

describe("admin auth crypto", () => {
  it("hashes passwords with Argon2id and verifies without storing plaintext", async () => {
    const hash = await hashPassword("museum-at-midnight");
    expect(hash).toContain("argon2id");
    expect(hash).not.toContain("museum-at-midnight");
    await expect(verifyPassword(hash, "museum-at-midnight")).resolves.toBe(true);
    await expect(verifyPassword(hash, "wrong-password")).resolves.toBe(false);
  });

  it("creates stable token digests", () => {
    expect(hashOpaqueToken("token")).toBe(hashOpaqueToken("token"));
    expect(hashOpaqueToken("token")).not.toBe(hashOpaqueToken("other"));
  });
});

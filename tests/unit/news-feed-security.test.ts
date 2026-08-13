import { describe, expect, it } from "vitest";
import { isPublicNewsAddress, normalizeNewsFeedUrl, readBoundedNewsFeed } from "@/lib/news/feed-security";

describe("news feed URL security", () => {
  it("accepts canonical public HTTPS feeds", () => {
    expect(normalizeNewsFeedUrl("https://news.example.org/world.xml#latest")).toBe("https://news.example.org/world.xml");
    expect(isPublicNewsAddress("8.8.8.8")).toBe(true);
    expect(isPublicNewsAddress("2606:4700:4700::1111")).toBe(true);
  });

  it("rejects local, private and reserved targets", () => {
    for (const url of ["http://news.example.org/feed", "https://localhost/feed", "https://127.0.0.1/feed", "https://10.2.3.4/feed", "https://[::1]/feed", "https://service.internal/feed"]) {
      expect(() => normalizeNewsFeedUrl(url)).toThrow();
    }
    expect(isPublicNewsAddress("192.168.1.2")).toBe(false);
    expect(isPublicNewsAddress("169.254.1.1")).toBe(false);
    expect(isPublicNewsAddress("2001:db8::1")).toBe(false);
  });

  it("bounds feed bodies even when content length is absent", async () => {
    await expect(readBoundedNewsFeed(new Response("1234"), 3)).rejects.toThrow("exceeds");
    await expect(readBoundedNewsFeed(new Response("1234"), 4)).resolves.toBe("1234");
  });
});

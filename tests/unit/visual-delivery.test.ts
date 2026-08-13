import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchVisualImage, assertAllowedVisualImageUrl, visualImageIsAvailable } from "@/lib/visuals/delivery";
import { getMockVisual } from "@/tests/factories";

afterEach(() => vi.unstubAllGlobals());

describe("visual image delivery", () => {
  it("allows only provider-owned HTTPS image hosts", () => {
    expect(assertAllowedVisualImageUrl("MET", "https://images.metmuseum.org/CRDImages/a.jpg").hostname).toBe("images.metmuseum.org");
    expect(() => assertAllowedVisualImageUrl("MET", "https://example.test/a.jpg")).toThrow("not allowed");
    expect(() => assertAllowedVisualImageUrl("MET", "http://images.metmuseum.org/a.jpg")).toThrow("not allowed");
  });

  it("falls back from a stale thumbnail to a valid full image", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("forbidden", { status: 403, headers: { "Content-Type": "text/html" } }))
      .mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "image/jpeg" } }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await fetchVisualImage(getMockVisual({
      provider: "MET",
      thumbnailUrl: "https://images.metmuseum.org/CRDImages/thumb.jpg",
      imageUrl: "https://images.metmuseum.org/CRDImages/full.jpg",
    }));

    expect(response?.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await response?.body?.cancel();
  });

  it("rejects HTML error pages presented as visual sources", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("blocked", { status: 200, headers: { "Content-Type": "text/html" } })));
    await expect(fetchVisualImage(getMockVisual({
      provider: "AIC",
      thumbnailUrl: "https://www.artic.edu/iiif/2/thumb.jpg",
      imageUrl: "https://www.artic.edu/iiif/2/full.jpg",
    }))).resolves.toBeNull();
  });

  it("accepts bundled SIGNAL fallbacks without a network request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(visualImageIsAvailable(getMockVisual({ provider: "SIGNAL", imageUrl: "/fallback/field-01.svg" }))).resolves.toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

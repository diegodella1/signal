import { afterEach, describe, expect, it, vi } from "vitest";
import { zodTextFormat } from "openai/helpers/zod";
import { buildJamendoFeaturedUrl, parseJamendoTracks } from "@/lib/providers/jamendo";
import { MetProvider, parseMetObject } from "@/lib/providers/met";
import { parseAicResponse } from "@/lib/providers/aic";
import { parseNasaResponse } from "@/lib/providers/nasa";
import { editorialDraftSchema, parseEditorialDraft, parseEditorialVerification } from "@/lib/providers/openai-editorial";

afterEach(() => vi.unstubAllGlobals());

describe("external provider schemas", () => {
  it("normalizes rights-complete Jamendo tracks and excludes invalid duration", () => {
    const tracks = parseJamendoTracks({
      headers: { status: "success" },
      results: [
        {
          id: "42", name: "North Window", duration: 241, artist_id: "7", artist_name: "Field Study",
          album_id: "9", album_name: "Rooms", audio: "https://prod-1.storage.jamendo.com/audio.mp3",
          audiodownload: "", image: "https://usercontent.jamendo.com/cover.jpg", shareurl: "https://www.jamendo.com/track/42",
          license_ccurl: "http://creativecommons.org/licenses/by-nc-sa/3.0/", musicinfo: { tags: { genres: ["ambient"], instruments: ["piano"] } }, popularity_total: "12",
        },
        {
          id: "43", name: "Too Short", duration: 20, artist_id: "8", artist_name: "Cut", audio: "https://prod-1.storage.jamendo.com/short.mp3",
          shareurl: "https://www.jamendo.com/track/43", license_ccurl: "https://creativecommons.org/licenses/by/4.0/",
        },
      ],
    });
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({ providerId: "42", durationSec: 241, active: false, licenseCode: "CC BY-NC-SA 3.0", creditLine: expect.stringContaining("via Jamendo") });
    expect(tracks[0]?.tags).toEqual(["ambient", "piano"]);
    expect(tracks[0]?.licenseUrl).toBe("https://creativecommons.org/licenses/by-nc-sa/3.0/");
  });

  it("builds a BestOf-like featured query without depending on Jamendo radio streams", () => {
    const url = buildJamendoFeaturedUrl("client-1", "jazz", 12);

    expect(url.origin + url.pathname).toBe("https://api.jamendo.com/v3.0/tracks/");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "client-1",
      featured: "1",
      tags: "jazz",
      groupby: "artist_id",
      boost: "popularity_month",
      durationbetween: "120_600",
    });
  });

  it("accepts only public-domain Met objects with stable imagery", () => {
    expect(parseMetObject({ objectID: 99, isPublicDomain: true, primaryImage: "https://images.metmuseum.org/a.jpg", primaryImageSmall: "https://images.metmuseum.org/s.jpg", objectURL: "https://www.metmuseum.org/art/collection/search/99", title: "A Vase", artistDisplayName: "Unknown", objectDate: "1880", medium: "Ceramic", department: "Decorative Arts", creditLine: "Gift of A", tags: [{ term: "Flowers" }] })).toMatchObject({ provider: "MET", providerId: "99", rightsStatus: "PUBLIC_DOMAIN", safeForDisplay: false });
    expect(parseMetObject({ objectID: 100, isPublicDomain: false, primaryImage: "https://images.metmuseum.org/b.jpg", objectURL: "https://www.metmuseum.org/art/collection/search/100", title: "Restricted" })).toBeNull();
  });

  it("continues a Met batch when search contains stale object IDs", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response(JSON.stringify({ total: 2, objectIDs: [404, 99] }), { status: 200 }))
        .mockResolvedValueOnce(new Response("missing", { status: 404 }))
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              objectID: 99,
              isPublicDomain: true,
              primaryImage: "https://images.metmuseum.org/a.jpg",
              objectURL: "https://www.metmuseum.org/art/collection/search/99",
              title: "A Vase",
            }),
            { status: 200 },
          ),
        ),
    );

    await expect(new MetProvider().search("geometry", 2)).resolves.toMatchObject([{ providerId: "99" }]);
  });

  it("builds AIC IIIF URLs only for public-domain records", () => {
    const rows = parseAicResponse({ config: { iiif_url: "https://www.artic.edu/iiif/2" }, data: [{ id: 12, title: "Blue", image_id: "abc", is_public_domain: true, artist_display: "Maker", date_display: "1902", medium_display: "Oil", department_title: "Modern Art", credit_line: "Gift", thumbnail: { width: 800, height: 600 }, classification_titles: ["painting"] }, { id: 13, title: "No", image_id: "def", is_public_domain: false }] });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.imageUrl).toBe("https://www.artic.edu/iiif/2/abc/full/843,/0/default.jpg");
  });

  it("keeps NASA assets in manual review and rejects non-images", () => {
    const rows = parseNasaResponse({ collection: { items: [{ href: "https://images-assets.nasa.gov/image/N1/collection.json", data: [{ nasa_id: "N1", title: "Nebula", media_type: "image", center: "JPL", photographer: "NASA", keywords: ["space"] }], links: [{ href: "https://images-assets.nasa.gov/image/N1/N1~orig.jpg", rel: "preview", render: "image" }] }, { data: [{ nasa_id: "V1", title: "Video", media_type: "video" }] }] } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ provider: "NASA", rightsStatus: "US_GOV_WORK", safeForDisplay: false });
  });

  it("validates structured editorial output and rejects invented shape", () => {
    const valid = { title: "A public archive maps the night", dek: "A measured update.", radioScript: "A public observatory released a source-linked map today. The collection is available for researchers and the public.", webBodyMd: "The observatory published the dataset.", topics: ["science"], entities: ["Observatory"], places: [], claims: [{ text: "The dataset was published.", sourceUrls: ["https://example.org/release"] }], confidence: 0.92, sensitivity: "LOW" };
    expect(parseEditorialDraft(valid).confidence).toBe(0.92);
    expect(parseEditorialVerification({ ...valid, profileFit: true, profileReason: "Material public relevance for a global audience." }).profileFit).toBe(true);
    expect(() => parseEditorialVerification(valid)).toThrow();
    expect(() => parseEditorialDraft({ title: "No sources" })).toThrow();
  });

  it("emits an OpenAI-compatible source URL schema while retaining HTTP validation", () => {
    const format = zodTextFormat(editorialDraftSchema, "signal_editorial_draft");

    expect(format).toMatchObject({ type: "json_schema", strict: true });
    expect(JSON.stringify(format)).not.toContain('"format":"uri"');
    expect(() => parseEditorialDraft({
      title: "A public archive maps the night",
      dek: "A measured update.",
      radioScript: "A public observatory released a source-linked map today. The collection is available for researchers and the public.",
      webBodyMd: "The observatory published the dataset.",
      topics: ["science"],
      entities: [],
      places: [],
      claims: [{ text: "The dataset was published.", sourceUrls: ["javascript:alert(1)"] }],
      confidence: 0.92,
      sensitivity: "LOW",
    })).toThrow();
  });
});

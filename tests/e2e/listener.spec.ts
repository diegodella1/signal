import { expect, request as playwrightRequest, test } from "@playwright/test";

test.setTimeout(90_000);

test("listener sees the live HUD, starts playback and rejoins the global signal", async ({ page }) => {
  const legacyBoundaryRequests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/boundary")) legacyBoundaryRequests.push(request.url());
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "SIGNAL" })).toBeVisible();
  await expect(page.locator(".signal-player")).toHaveAttribute("data-hydrated", "true", { timeout: 30_000 });
  await expect(page.getByText("Source monitor", { exact: true })).toHaveCount(0);
  await expect(page.locator(".track-credit, .editorial-card").first()).toBeVisible();
  await expect(page.locator(".visual-caption")).toContainText("original SIGNAL fallback");
  const newsCrawler = page.getByRole("region", { name: "Latest news" });
  await expect(newsCrawler).toBeVisible();
  await expect(newsCrawler.locator(".signal-ticker-track")).toContainText("SIGNAL demo");
  const crawlerFontSize = await newsCrawler.locator(".signal-ticker-item > span").first().evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).fontSize),
  );
  expect(crawlerFontSize).toBeGreaterThanOrEqual(19.2);
  await expect(newsCrawler.locator(".signal-ticker-item b").first()).toContainText("SIGNAL");
  await expect(page.locator(".weather-hud")).toBeVisible();
  await expect(page.locator(".fx-hud")).toContainText("EUR");
  await expect(page.getByRole("group", { name: "Default news frequency" })).toHaveCount(0);
  await expect(page.locator(".signal-player a")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const playButton = page.getByRole("button", { name: "Play SIGNAL" });
  await expect(playButton).toBeEnabled();
  const sessionResponse = page.waitForResponse(
    (response) => response.url().endsWith("/api/sessions") && response.request().method() === "POST",
    { timeout: 45_000 },
  );
  await playButton.click();
  await expect((await sessionResponse).ok()).toBe(true);
  const audio = page.locator("audio");
  await expect(audio).toHaveAttribute("src", /\/api\/demo\/audio\/(?:track|news|culture)-\d+/, { timeout: 30_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Play" })).toBeEnabled();
  const liveStateResponse = page.waitForResponse(
    (response) => response.url().endsWith("/api/station/state") && response.request().method() === "GET",
    { timeout: 45_000 },
  );
  await page.getByRole("button", { name: "Play" }).click();
  await expect((await liveStateResponse).ok()).toBe(true);
  expect(legacyBoundaryRequests).toEqual([]);
});

test("two listeners resolve the same global segment and live position", async ({}, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  if (typeof baseURL !== "string") throw new Error("Playwright baseURL is required.");
  const contextA = await playwrightRequest.newContext({ baseURL });
  const contextB = await playwrightRequest.newContext({ baseURL });
  await contextA.get("/api/station/state");

  await expect.poll(async () => {
    const [responseA, responseB] = await Promise.all([
      contextA.get("/api/station/state", { headers: { "Cache-Control": "no-cache" } }),
      contextB.get("/api/station/state", { headers: { "Cache-Control": "no-cache" } }),
    ]);
    const [listenerA, listenerB] = await Promise.all([responseA.json(), responseB.json()]);
    return listenerA.current.segmentId === listenerB.current.segmentId
      && Math.abs(listenerA.current.offsetSec - listenerB.current.offsetSec) < 1;
  }, { timeout: 20_000 }).toBe(true);

  await Promise.all([contextA.dispose(), contextB.dispose()]);
});

test("global visual renders as one settled layer", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".signal-player")).toHaveAttribute("data-hydrated", "true", { timeout: 30_000 });
  const current = page.locator('[data-visual-layer="current"]');
  await expect(current).toHaveCount(1);
  await expect(current).toHaveAttribute("src", /\/fallback\/field-\d+\.svg/);
  await expect(page.locator('[data-visual-layer="outgoing"]')).toHaveCount(0);
});

test("TV layout keeps readable controls and metadata inside overscan-safe bounds", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "TV breakpoints are covered once by the desktop browser project.");

  const televisionViewports = [
    { label: "720p", width: 1280, height: 720 },
    { label: "1080p", width: 1920, height: 1080 },
    { label: "4K", width: 3840, height: 2160 },
  ];

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".signal-player")).toBeVisible({ timeout: 30_000 });

  for (const viewport of televisionViewports) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

    const [brand, live, strip, play] = await Promise.all([
      page.locator(".station-brand").boundingBox(),
      page.locator(".station-live").boundingBox(),
      page.locator(".broadcast-strip").boundingBox(),
      page.getByRole("button", { name: "Play SIGNAL" }).boundingBox(),
    ]);
    expect(brand?.x, `${viewport.label} brand safe area`).toBeGreaterThanOrEqual(viewport.width * 0.04);
    expect(live ? viewport.width - live.x - live.width : 0, `${viewport.label} live safe area`).toBeGreaterThanOrEqual(viewport.width * 0.04);
    expect(strip?.x, `${viewport.label} transport safe area`).toBeGreaterThanOrEqual(viewport.width * 0.04);
    expect(strip ? viewport.height - strip.y - strip.height : 0, `${viewport.label} bottom safe area`).toBeGreaterThanOrEqual(viewport.height * 0.04);
    expect(play?.width, `${viewport.label} play width`).toBeGreaterThanOrEqual(56);
    expect(play?.height, `${viewport.label} play height`).toBeGreaterThanOrEqual(56);

    const styles = await page.evaluate(() => ({
      credit: Number.parseFloat(getComputedStyle(document.querySelector(".visual-credit")!).fontSize),
      headline: Number.parseFloat(getComputedStyle(document.querySelector(".signal-ticker-item > span")!).fontSize),
      detailsOpacity: Number.parseFloat(getComputedStyle(document.querySelector(".transport-details")!).opacity),
      detailsVisibility: getComputedStyle(document.querySelector(".transport-details")!).visibility,
    }));
    expect(styles.credit, `${viewport.label} credit size`).toBeGreaterThanOrEqual(12);
    expect(styles.headline, `${viewport.label} headline size`).toBeGreaterThanOrEqual(28);
    expect(styles.detailsOpacity, `${viewport.label} transport opacity`).toBe(1);
    expect(styles.detailsVisibility, `${viewport.label} transport visibility`).toBe("visible");
  }
});

test("owner can sign in and reorder the station", async ({ page }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Password").fill("this-is-a-valid-test-password");
  await page.getByRole("button", { name: /Enter console/ }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  const newsCadence = page.getByRole("group", { name: "Default news frequency" });
  await expect(newsCadence).toBeVisible();
  const moreNews = newsCadence.getByRole("button", { name: "More" });
  const balancedNews = newsCadence.getByRole("button", { name: "Balanced" });
  await expect(moreNews).toBeEnabled({ timeout: 45_000 });
  await moreNews.click();
  await expect(moreNews).toHaveAttribute("aria-pressed", "true");
  await expect(balancedNews).toBeEnabled();
  await balancedNews.click();
  await expect(newsCadence.getByRole("button", { name: "Balanced" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Voice & style" }).click();
  await expect(page.getByRole("heading", { name: "Voice, prompt & style" })).toBeVisible();
  await page.getByLabel("Primary voice").selectOption("marin");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Voice and editorial style saved.")).toBeVisible();
  await page.getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByRole("heading", { name: "Manual order" })).toBeVisible();
  await page.getByRole("button", { name: /Move Soft Geometry down/ }).click();
  await page.getByRole("button", { name: "Publish order" }).click();
  await expect(page.getByText("Schedule published with a new revision.")).toBeVisible();

  await page.getByRole("button", { name: "Visuals" }).click();
  await expect(page.getByRole("heading", { name: /visual assets/ })).toBeVisible();
  const visualCards = page.locator(".visual-review-grid article");
  await expect(visualCards).toHaveCount(6);
  for (let index = 0; index < await visualCards.count(); index += 1) {
    const card = visualCards.nth(index);
    await card.scrollIntoViewIfNeeded();
    await expect(card).toHaveAttribute("data-visual-status", "ready");
    await expect.poll(() => card.locator("img").evaluate((image) => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0)).toBe(true);
  }

  await page.getByRole("button", { name: "Operations" }).click();
  const fullStop = page.getByRole("button", { name: "Engage Full stop" });
  await expect(fullStop).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await fullStop.click();
  await expect(page.getByRole("heading", { name: "Full stop engaged" })).toBeVisible();
  await expect(page.locator(".operation-actions button").first()).toBeDisabled();

  await page.getByRole("button", { name: "Resume operations" }).click();
  await expect(page.getByRole("heading", { name: "Automation running" })).toBeVisible();
  await expect(page.locator(".operation-actions button").first()).toBeEnabled();
});

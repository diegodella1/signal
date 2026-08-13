import { expect, test } from "@playwright/test";

test.setTimeout(90_000);

test("listener sees the live HUD, starts playback and recovers a boundary", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "SIGNAL" })).toBeVisible();
  await expect(page.locator(".signal-player")).toHaveAttribute("data-hydrated", "true", { timeout: 30_000 });
  await expect(page.getByText("Source monitor", { exact: true })).toHaveCount(0);
  await expect(page.locator(".track-credit")).toContainText("synthetic SIGNAL demo tone");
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
  await expect(audio).toHaveAttribute("src", /\/api\/demo\/audio\/track-\d+/, { timeout: 30_000 });
  await expect(page.locator(".track-title")).toBeVisible();
  expect((await page.locator(".track-title").textContent())?.trim().length).toBeGreaterThan(0);
  const previousSource = await audio.getAttribute("src");
  const boundaryResponse = page.waitForResponse((response) => response.url().includes("/boundary") && response.request().method() === "POST", { timeout: 45_000 });
  await audio.evaluate((element) => {
    const audioElement = element as HTMLAudioElement;
    audioElement.pause();
    audioElement.dispatchEvent(new Event("ended", { bubbles: true }));
  });
  await expect((await boundaryResponse).ok()).toBe(true);
  await expect.poll(() => audio.getAttribute("src"), { timeout: 30_000 }).not.toBe(previousSource);
});

test("visual rotation changes the image and settles to one rendered layer", async ({ page }) => {
  await page.clock.install();
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".signal-player")).toHaveAttribute("data-hydrated", "true", { timeout: 30_000 });
  const current = page.locator('[data-visual-layer="current"]');
  await expect(current).toHaveCount(1);
  await expect(page.locator(".visual-stage")).toHaveAttribute("data-visual-count", "3");
  const firstSource = await current.getAttribute("src");

  await page.clock.runFor(35_000);
  const activeVisual = page.locator('[data-visual-layer="current"], [data-visual-layer="incoming"]').first();
  const outgoing = page.locator('[data-visual-layer="outgoing"]');
  await expect.poll(() => activeVisual.getAttribute("src"), { timeout: 20_000 }).not.toBe(firstSource);

  await page.clock.runFor(1_300);
  await expect(outgoing).toHaveCount(0);
  await expect(page.locator('[data-visual-layer="current"]')).toHaveCount(1);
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
});

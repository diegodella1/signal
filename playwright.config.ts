import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.005 } },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    trace: "on-first-retry",
  },
  projects: [
    { name: "phone-390", use: { ...devices["Pixel 5"], browserName: "chromium", viewport: { width: 390, height: 844 } } },
    { name: "tablet", use: { browserName: "chromium", viewport: { width: 768, height: 1024 } } },
    { name: "desktop", use: { browserName: "chromium", viewport: { width: 1440, height: 900 } } },
  ],
  webServer: {
    command: "pnpm demo",
    url: "http://127.0.0.1:3000/api/health",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      SIGNAL_DEMO_MODE: "true",
      ADMIN_PASSWORD_HASH: "$argon2id$v=19$m=19456,t=3,p=1$CAVPR/pdv7rbkOmnAlWGLA$/1EB0dHYvFgP1pX6CZaiP9Mas6yvlEeSRrvQVrNMwNE",
      NEXT_PUBLIC_ANALYTICS_ENABLED: "false",
    },
  },
});

import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./live-e2e",
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: "list",
  outputDir: "test-results/live-pilot",
  use: {
    channel:
      process.env.PLAYWRIGHT_CHANNEL ||
      (process.platform === "win32" ? "msedge" : "chromium"),
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});

import { defineConfig } from "@playwright/test";

const port = Number(process.env.PILOT_E2E_PORT || 5174);
const origin = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./pilot-e2e",
  workers: 1,
  timeout: 45_000,
  outputDir: "test-results/pilot",
  use: {
    channel:
      process.env.PLAYWRIGHT_CHANNEL ||
      (process.platform === "win32" ? "msedge" : "chromium"),
    baseURL: origin,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url: origin,
    env: {
      VITE_APP_MODE: "pilot",
      VITE_API_URL: "https://api.pilot.test",
      VITE_SUPABASE_URL: "https://auth.pilot.test",
      VITE_SUPABASE_PUBLISHABLE_KEY: "public-test-key",
      VITE_PILOT_SUPPORT_URL: "https://support.pilot.test",
    },
  },
});

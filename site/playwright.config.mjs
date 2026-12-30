import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "test",
  testMatch: "*.spec.mjs",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  timeout: 15_000,
  use: { baseURL: "http://127.0.0.1:4173", contextOptions: { reducedMotion: "reduce" } },
  projects: [
    { name: "computer", use: { viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
  ],
  webServer: { command: "node test/server.mjs", url: "http://127.0.0.1:4173", reuseExistingServer: !process.env.CI },
});

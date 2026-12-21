import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.js",
  workers: 1,
  outputDir: ".local/browser-results",
  use: {
    baseURL: "http://127.0.0.1:8130",
    channel: "chrome",
    actionTimeout: 6000,
    navigationTimeout: 15000,
  },
  webServer: {
    command: "python -m tests.browser_server",
    url: "http://127.0.0.1:8130/health/live",
  },
});

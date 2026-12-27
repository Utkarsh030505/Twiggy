import { defineConfig } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);
for (const key of ["SUPABASE_URL", "DATABASE_URL"]) {
  const url = process.env[key];
  if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
    throw new Error("Browser tests require local PostgreSQL and Supabase Auth.");
  }
}
const baseURL = "http://127.0.0.1:3586";
export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  timeout: 45000,
  use: { baseURL, launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined } },
  webServer: {
    command: "npm run start -- --hostname 127.0.0.1 --port 3586",
    url: baseURL, timeout: 120000,
    env: { TWIGGY_FIXTURES:"1", GEMINI_API_KEY: "", MIGRATION_DATABASE_URL: "" },
  },
});

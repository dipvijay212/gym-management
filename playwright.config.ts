import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const db = "127.0.0.1:54329/gym_e2e";
const env = {
  DATABASE_URL: `postgres://app_user:app_password@${db}`, DATABASE_ADMIN_URL: `postgres://postgres:postgres@${db}`,
  APP_URL: `http://localhost:${PORT}`, BETTER_AUTH_SECRET: "e2e-only-secret-e2e-only-secret-1234", SMTP_HOST: "", CLOUDINARY_CLOUD_NAME: "", CLOUDINARY_API_KEY: "", CLOUDINARY_API_SECRET: "",
};

/** Runs against a production build, with its own local database that is rebuilt every time. */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  workers: 3,
  fullyParallel: true,
  use: { baseURL: env.APP_URL, actionTimeout: 10_000, navigationTimeout: 15_000, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [{ name: "iphone-safari", use: { ...devices["iPhone 14"] } }],
  webServer: {
    command: `tsx scripts/reset-e2e.ts && npm run db:migrate && npm run db:seed && npm run start -- -p ${PORT}`,
    url: `${env.APP_URL}/api/health`, timeout: 90_000, env, reuseExistingServer: false,
  },
});

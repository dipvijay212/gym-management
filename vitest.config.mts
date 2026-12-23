import path from "node:path";
import { defineConfig } from "vitest/config";

const resolve = { alias: { "@": path.resolve("src"), "server-only": path.resolve("tests/empty.ts") } };

export default defineConfig({
  test: {
    projects: [
      { resolve, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      { resolve, test: { name: "integration", include: ["tests/integration/**/*.test.ts"], globalSetup: "tests/integration/setup.ts", env: testEnv(), testTimeout: 20_000, hookTimeout: 30_000 } },
    ],
  },
});

// Always the local test database, never the one in .env.local.
function testEnv() {
  return {
    DATABASE_URL: "postgres://app_user:app_password@127.0.0.1:54329/gym_test",
    DATABASE_ADMIN_URL: "postgres://postgres:postgres@127.0.0.1:54329/gym_test",
  };
}

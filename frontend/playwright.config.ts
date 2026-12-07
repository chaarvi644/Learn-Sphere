import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

const PY = process.env.E2E_PYTHON ?? "python";
const backendDir = path.resolve(__dirname, "../backend");
const FRONT = process.env.E2E_FRONTEND_CMD ?? "npm run dev";

export default defineConfig({
  testDir: "./e2e",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    screenshot: "only-on-failure",
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "node e2e/mock-ollama.mjs", port: 11435, reuseExistingServer: !process.env.CI },
    {
      command: `${PY} -c "import os;os.path.exists('e2e.db') and os.remove('e2e.db')" && ${PY} -m uvicorn app.main:app --port 8000`,
      cwd: backendDir,
      url: "http://localhost:8000/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        DATABASE_URL: "sqlite:///./e2e.db",
        SECRET_KEY: "e2e-secret-e2e-secret-e2e-secret-123",
        ADMIN_EMAIL: "admin@example.com",
        ADMIN_PASSWORD: "AdminPass123!",
        RATE_LIMIT_ENABLED: "false",
        OLLAMA_BASE_URL: "http://127.0.0.1:11435",
        CORS_ORIGINS: "http://localhost:3000",
      },
    },
    { command: FRONT, url: "http://localhost:3000", reuseExistingServer: !process.env.CI, timeout: 120_000, env: { NEXT_PUBLIC_API_URL: "http://localhost:8000" } },
  ],
});

import { defineConfig } from "@playwright/test";

const python = process.env.SALTSTONE_PYTHON ?? "python";

// E2E_BASE_URL points the tests at an already-running stack (e.g. docker compose on :8080).
const external = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  retries: 0,
  use: {
    baseURL: external ?? "http://localhost:5173",
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: external ? undefined : [
    {
      command: `${python} -m uvicorn main:app --port 8000`,
      cwd: "../server",
      url: "http://localhost:8000/health",
      reuseExistingServer: true,
      timeout: 60_000,
    },
    { command: "npx vite --port 5173", url: "http://localhost:5173", reuseExistingServer: true },
  ],
});

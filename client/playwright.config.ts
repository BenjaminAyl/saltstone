import { defineConfig } from "@playwright/test";

const python = process.env.SALTSTONE_PYTHON ?? "python";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  retries: 0,
  use: {
    baseURL: "http://localhost:5173",
    trace: "off",
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: [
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

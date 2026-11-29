import path from "node:path";
import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT || 3210);
const dataDir = path.resolve(".e2e-data");
// Sæt E2E_BASE_URL for at teste en allerede kørende installation (fx Docker-containeren) i stedet for at starte en ny.
// Den skal være frisk og tom, og brugerne skal have adgangskoderne nedenfor (USER1/USER2 i .env).
const external = process.env.E2E_BASE_URL;

/**
 * E2E-tests kører mod et rigtigt produktionsbyg med en frisk, tom datamappe (.e2e-data),
 * i en mobil-viewport på 375 px.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  reporter: [["list"]],
  use: {
    baseURL: external || `http://localhost:${PORT}`,
    viewport: { width: 375, height: 812 },
    isMobile: true,
    hasTouch: true,
    locale: "da-DK",
    timezoneId: "Europe/Copenhagen",
    // Sæt PLAYWRIGHT_CHROMIUM_PATH, hvis du vil bruge en allerede installeret Chromium.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
  },
  webServer: external ? undefined : {
    command: `node -e "require('fs').rmSync('.e2e-data',{recursive:true,force:true})" && npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      DATA_DIR: dataDir,
      COOKIE_SECURE: "false",
      APP_TIMEZONE: "Europe/Copenhagen",
      USER1_EMAIL: "mor@example.com",
      USER1_PASSWORD: "e2e-hemmelig-mor",
      USER1_NAME: "Mor",
      USER2_EMAIL: "far@example.com",
      USER2_PASSWORD: "e2e-hemmelig-far",
      USER2_NAME: "Far",
      CHILD_NAME: "Aksel",
      CHILD_BIRTH_DATE: "2024-04-01",
    },
  },
});

import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./apps/web/test",
  use: { trace: "retain-on-failure" },
  webServer: {
    command: "npm run start:lan",
    wait: { stdout: /Server listening at http:\/\/127\.0\.0\.1:(?<LOREKEEPER_TEST_PORT>\d+)/ },
    env: {
      DB_PATH: "../../data/playwright.db",
      DM_MODE: "mock",
      OPENAI_API_KEY: "",
      SCENE_IMAGE_LOCAL_URL: "",
      LOG_LEVEL: "info",
      LOREKEEPER_NO_LISTEN: "0",
      PORT: "0",
    },
  },
});

import { defineConfig } from "@playwright/test";
import { resolve } from "node:path";

const liveStory = process.env.STORY_LIVE_TEST === "1";

export default defineConfig({
  testDir: "./apps/web/test",
  use: { trace: "retain-on-failure" },
  webServer: {
    command: liveStory ? "node --import tsx apps/server/test/live-story-server.ts" : "npm run start:lan",
    wait: { stdout: /Server listening at http:\/\/127\.0\.0\.1:(?<LOREKEEPER_TEST_PORT>\d+)/ },
    env: {
      DB_PATH: liveStory ? resolve(`data/playwright-story-${process.pid}.db`) : "../../data/playwright.db",
      ...(liveStory ? { SCENE_IMAGE_AUTO_GENERATE: "false" } : { DM_MODE: "mock", OPENAI_API_KEY: "" }),
      SCENE_IMAGE_LOCAL_URL: "",
      LOG_LEVEL: "info",
      LOREKEEPER_NO_LISTEN: "0",
      PORT: "0",
    },
  },
});

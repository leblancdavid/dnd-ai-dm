import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const here = path.dirname(fileURLToPath(import.meta.url));

// Root .env is the documented location; allow an override next to the server.
config({ path: path.resolve(here, "../../../.env") });
config({ path: path.resolve(here, "../.env") });

export type DmMode = "auto" | "openai" | "mock" | "chatgpt";

const requestedMode = (process.env.DM_MODE ?? "auto").toLowerCase();
const dmMode: DmMode =
  requestedMode === "openai" || requestedMode === "mock" || requestedMode === "chatgpt"
    ? requestedMode : "auto";

const openaiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
const sceneImageLocalSteps = Number(process.env.SCENE_IMAGE_LOCAL_STEPS);
const sceneImageOpenAIQuality = process.env.SCENE_IMAGE_OPENAI_QUALITY?.trim().toLowerCase();

export const env = {
  port: Number(process.env.PORT ?? 8787),
  openaiKey,
  sceneImageAutoGenerate: process.env.SCENE_IMAGE_AUTO_GENERATE?.trim().toLowerCase() !== "false",
  sceneImageLocalUrl: process.env.SCENE_IMAGE_LOCAL_URL?.trim() ?? "",
  sceneImageLocalProfile: process.env.SCENE_IMAGE_LOCAL_PROFILE?.trim().toLowerCase() === "sdxl" ? "sdxl" : "sd15",
  sceneImageLocalSteps: Number.isInteger(sceneImageLocalSteps) && sceneImageLocalSteps >= 1 && sceneImageLocalSteps <= 100
    ? sceneImageLocalSteps : 28,
  sceneImageOpenAIModel: process.env.SCENE_IMAGE_OPENAI_MODEL?.trim() || "gpt-image-1.5",
  sceneImageOpenAIQuality: sceneImageOpenAIQuality === "low" || sceneImageOpenAIQuality === "high"
    ? sceneImageOpenAIQuality : "medium",
  model: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
  chatGptModel: process.env.CHATGPT_MODEL?.trim() ?? "",
  dmMode,
  /** True when the server should use canned narration instead of OpenAI. */
  mock: dmMode === "mock" || (dmMode === "auto" && !openaiKey),
  dbPath: process.env.DB_PATH?.trim() ?? "",
};

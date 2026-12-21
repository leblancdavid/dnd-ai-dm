// node --import tsx scripts/benchmark-voices.mjs [path-to-python]
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { narratorSamples, defaultNarratorVoice } from "@dnd/shared";
import { renderNarration } from "../apps/server/src/narrator.ts";

mkdirSync("data/auditions", { recursive: true });
for (const [scene, text] of Object.entries(narratorSamples)) {
  const timing = {};
  const wav = await renderNarration(text, defaultNarratorVoice, { timing });
  writeFileSync(`data/auditions/Kokoro-${scene}.wav`, wav);
  console.log("Kokoro", scene, "load ms", Math.round(timing.modelMs), "render ms",
    Math.round(timing.synthesisMs), "audio seconds", (wav.readUInt32LE(40) / wav.readUInt32LE(28)).toFixed(2));
}
if (process.argv[2]) execFileSync(process.argv[2], ["scripts/benchmark-voices.py", JSON.stringify(narratorSamples)], { stdio: "inherit" });

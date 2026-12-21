import { Worker } from "node:worker_threads";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import chapters from "./chapters.mjs";

export function clip(text) {
  return `data/tutorial/${createHash("sha256").update(text).digest("hex")}.wav`;
}

if (process.argv[1]?.endsWith("narrate.mjs")) {
  mkdirSync("data/tutorial", { recursive: true });
  const worker = new Worker(new URL("../../apps/server/src/narrator-worker.mjs", import.meta.url));
  try {
    for (const [id, , , lines] of chapters) {
      for (const text of lines) {
        if (existsSync(clip(text))) continue;
        worker.postMessage({ text, voice: "bm_george" });
        const [result] = await once(worker, "message");
        if (result.error) throw new Error(result.error);
        writeFileSync(clip(text), Buffer.from(result.wav));
      }
      console.log(id);
    }
  } finally {
    await worker.terminate();
  }
}

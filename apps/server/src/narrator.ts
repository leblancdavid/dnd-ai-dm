import { Worker } from "node:worker_threads";
import type { NarratorVoice } from "@dnd/shared";

export const narratorPreview = "The lantern flickers. Beyond the ruined archway, someone whispers, “You came back.”";

let renderer: Worker | undefined;
type RenderResult = { wav: ArrayBuffer } | { error: string };

function startRenderer(): Worker {
  const worker = new Worker(new URL("./narrator-worker.mjs", import.meta.url), { execArgv: [] });
  const forgetWorker = () => {
    if (renderer === worker) renderer = undefined;
  };
  worker.on("error", forgetWorker);
  worker.once("exit", forgetWorker);
  return worker;
}

function renderOnWorker(text: string, voice: NarratorVoice): Promise<Buffer> {
  const worker = renderer ??= startRenderer();
  worker.ref();
  return new Promise((resolve, reject) => {
    function cleanup() {
      worker.off("message", receive);
      worker.off("error", fail);
      worker.off("exit", exited);
      worker.unref();
    }
    function fail(error: Error) {
      cleanup();
      reject(error);
    }
    function exited(code: number) {
      fail(new Error(`Kokoro worker exited before generating audio (code ${code}).`));
    }
    function receive(result: RenderResult) {
      cleanup();
      if ("error" in result) reject(new Error(result.error));
      else resolve(Buffer.from(result.wav));
    }
    worker.once("message", receive);
    worker.once("error", fail);
    worker.once("exit", exited);
    worker.postMessage({ text, voice });
  });
}

const cached = new Map<string, Buffer>();
const pending = new Map<string, Promise<Buffer>>();
let generation = Promise.resolve();

export function renderNarration(text: string, voice: NarratorVoice, { prefetch = false } = {}): Promise<Buffer> | null {
  const key = `${voice}:${text}`;
  const ready = cached.get(key);
  if (ready) {
    cached.delete(key);
    cached.set(key, ready);
    return Promise.resolve(ready);
  }
  const existing = pending.get(key);
  if (existing) return existing;
  // Leave room for playback when several browsers or voices are warming clips.
  if (pending.size >= (prefetch ? 6 : 12)) return null;

  const render = generation.then(async () => {
    const wav = await renderOnWorker(text, voice);
    cached.set(key, wav);
    const oldest = cached.keys().next().value;
    if (cached.size > 32 && oldest !== undefined) cached.delete(oldest);
    return wav;
  }).finally(() => pending.delete(key));
  pending.set(key, render);
  generation = render.then(() => {}, () => {});
  return render;
}

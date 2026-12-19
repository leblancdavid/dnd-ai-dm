import { Worker } from "node:worker_threads";
import { defaultNarratorVoice, narratorPresets, type NarratorVoice } from "@dnd/shared";

// Apply after campaign pronunciations. Keep the saved story and clip IDs intact.
export function performancePlan(text: string, voice: NarratorVoice) {
  const pace = narratorPresets.find(p => p.voice === voice)?.pace ?? 1;
  const spoken = text.trim()
    .replace(/\bD&D\b/g, "Dungeons and Dragons")
    .replace(/\b(HP|AC|DC|XP|NPC)\b/g, word => word.split("").join(" "))
    .replace(/\b(\d*)d(4|6|8|10|12|20|100)\b/gi, (_, count, sides) => `${count ? count + " " : ""}dee ${sides}`)
    .replace(/\b(\d+) ft\b(?:\.(?=\s+[a-z]))?/g, (_, n) => `${n} ${n === "1" ? "foot" : "feet"}`);
  // Isolate one substantial line of dialogue, keeping short interjections in context.
  const quote = /^(.{4,}[:,])\s+([“"][^“”"]{12,}[”"])$/u.exec(spoken);
  const phrases = quote ? [quote[1].replace(/,$/, ":"), quote[2]] : [spoken];
  return phrases.map((phrase, i) => {
    const ending = phrase.replace(/[”"]$/, "");
    const soft = /(?:…|\.{3})/.test(phrase) || (quote && /\b(?:whispers?|murmurs?)\b/i.test(quote[1]));
    const urgent = phrase.includes("!");
    const question = ending.endsWith("?");
    const dialogue = /^[“"]/.test(phrase);
    const speed = pace * (soft ? .93 : urgent ? 1.07 : question ? .97 : dialogue ? 1.02 : 1);
    const pauseMs = i < phrases.length - 1 ? 260 : /(?:…|\.{3}|:|—)$/.test(ending) ? 420 :
      question ? 340 : dialogue ? 300 : urgent ? 160 : ending.endsWith(".") ? 230 : 100;
    return { text: phrase, speed, pauseMs };
  });
}

let renderer: Worker | undefined;
type RenderResult = { wav: ArrayBuffer; modelMs:number; synthesisMs:number } | { error: string };
export type NarrationTiming = {source?:"cache"|"shared"|"render"; queueMs?:number; modelMs?:number; synthesisMs?:number};

function startRenderer(): Worker {
  const worker = new Worker(new URL("./narrator-worker.mjs", import.meta.url), { execArgv: [] });
  const forgetWorker = () => {
    if (renderer === worker) renderer = undefined;
  };
  worker.on("error", forgetWorker);
  worker.once("exit", forgetWorker);
  return worker;
}

// Load the model while a turn is being adjudicated, without supplying any draft.
export function prepareNarrator() {
  if (renderer) return;
  renderer = startRenderer();
  renderer.unref();
  renderer.postMessage({ warm: true });
}

function renderOnWorker(text: string, voice: NarratorVoice, timing:NarrationTiming): Promise<Buffer> {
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
      else {
        timing.modelMs = result.modelMs;
        timing.synthesisMs = result.synthesisMs;
        resolve(Buffer.from(result.wav));
      }
    }
    worker.once("message", receive);
    worker.once("error", fail);
    worker.once("exit", exited);
    worker.postMessage({ phrases: performancePlan(text, voice), voice });
  });
}

const cached = new Map<string, Buffer>();
const pending = new Map<string, { audio: Promise<Buffer>; prefetch: boolean; render: () => Promise<void>; timing:NarrationTiming }>();
let rendering = false;

async function drainNarration(): Promise<void> {
  rendering = true;
  while (pending.size) {
    let next = pending.entries().next().value!;
    for (const entry of pending) {
      if (!entry[1].prefetch) {
        next = entry;
        break;
      }
    }
    const [key, job] = next;
    await job.render();
    pending.delete(key);
  }
  rendering = false;
}

export function renderNarration(text: string, voice: NarratorVoice,
  { prefetch = false, timing = {}, idleOnly = false }: {prefetch?:boolean; timing?:NarrationTiming; idleOnly?:boolean} = {}): Promise<Buffer> | null {
  if (idleOnly && rendering) return null;
  // A browser may remember a voice from a previous host configuration.
  if (voice.startsWith("st_") && !process.env.SUPERTONIC_PYTHON?.trim()) voice = defaultNarratorVoice;
  const key = `${voice}:${text}`;
  const ready = cached.get(key);
  if (ready) {
    timing.source = "cache";
    cached.delete(key);
    cached.set(key, ready);
    return Promise.resolve(ready);
  }
  const existing = pending.get(key);
  if (existing) {
    // A clip being prefetched may now be the one a listener is waiting for.
    if (!prefetch) existing.prefetch = false;
    return existing.audio.then(bytes => {
      Object.assign(timing,existing.timing,{source:"shared"});
      return bytes;
    });
  }
  // Leave room for playback when several browsers or voices are warming clips.
  if (pending.size >= (prefetch ? 6 : 12)) return null;

  let render!: () => Promise<void>;
  const enqueued = performance.now();
  timing.source = "render";
  const audio = new Promise<Buffer>((resolve, reject) => {
    render = async () => {
      try {
        timing.queueMs = performance.now()-enqueued;
        const wav = await renderOnWorker(text, voice,timing);
        cached.set(key, wav);
        const oldest = cached.keys().next().value;
        if (cached.size > 32 && oldest !== undefined) cached.delete(oldest);
        resolve(wav);
      } catch (error) {
        reject(error);
      }
    };
  });
  pending.set(key, { audio, prefetch, render, timing });
  if (!rendering) void drainNarration();
  return audio;
}

import { parentPort } from "node:worker_threads";
import { KokoroTTS } from "kokoro-js";
import { AutoTokenizer, StyleTextToSpeech2Model } from "@huggingface/transformers";
import { availableParallelism } from "node:os";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

let model;
let python;

// Kokoro's convenience loader doesn't forward ONNX session options. Limit
// thread contention on the host while keeping the same tokenizer and weights.
async function loadKokoro() {
  const name = "onnx-community/Kokoro-82M-v1.0-ONNX";
  const [network, tokenizer] = await Promise.all([
    StyleTextToSpeech2Model.from_pretrained(name, {
      dtype: "q8", device: "cpu",
      session_options: { intraOpNumThreads: Math.min(4, availableParallelism()) },
    }),
    AutoTokenizer.from_pretrained(name),
  ]);
  return new KokoroTTS(network, tokenizer);
}

// The server queue serializes renders, so only one response is outstanding.
async function supertonic(phrase, voice) {
  if (!python) {
    const child = spawn(process.env.SUPERTONIC_PYTHON.trim(),
      ["-I", fileURLToPath(new URL("./supertonic_worker.py", import.meta.url))], { stdio: ["pipe", "pipe", "inherit"] });
    const reset = () => { if (python?.child === child) python = undefined; };
    child.on("error", reset);
    child.on("exit", reset);
    child.stdin.on("error", () => child.kill());
    python = { child, lines: createInterface({ input: child.stdout })[Symbol.asyncIterator]() };
  }
  const { child, lines } = python;
  const timeout = setTimeout(() => child.kill(), 60000);
  try {
    child.stdin.write(JSON.stringify({ ...phrase, voice: voice.slice(3) }) + "\n");
    const line = await lines.next();
    if (line.done) throw Error("Supertonic stopped before returning audio.");
    const { rate, audio } = JSON.parse(line.value);
    const bytes = Buffer.from(audio, "base64");
    return { sampling_rate: rate, audio: new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4) };
  } catch (error) {
    child.kill();
    python = undefined;
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// PCM16 WAV is widely supported on phones and takes half the space of float WAV.
function pcmWav(samples, sampleRate) {
  const dataSize = samples.length * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // Mono
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataSize, 40);
  samples.forEach((sample, index) => {
    wav.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(sample * 32768))), 44 + index * 2);
  });
  return wav.buffer;
}

parentPort.on("message", async ({ text, phrases, voice, warm }) => {
  try {
    const started = performance.now();
    const alternate = voice?.startsWith("st_");
    if (!alternate) model ??= loadKokoro().catch(error => {
      model = undefined;
      throw error;
    });
    const narrator = alternate ? null : await model;
    if (warm) return;
    const ready = performance.now();
    const chunks = [];
    let rate;
    for (const phrase of phrases ?? [{ text, speed: 1, pauseMs: 90 }]) {
      const audio = alternate ? await supertonic(phrase, voice)
        : await narrator.generate(phrase.text, { voice, speed: phrase.speed });
      rate = audio.sampling_rate;
      // Count model silence toward the pause. Keep a guard around quiet consonants.
      const samples = audio.audio;
      let start = 0, end = samples.length;
      while (start < end && Math.abs(samples[start]) < .001) start++;
      while (end > start && Math.abs(samples[end - 1]) < .001) end--;
      if (start === end) throw Error("No audible narration generated.");
      const guard = Math.round(rate * .04);
      const tail = Math.min(samples.length - end, guard);
      chunks.push(samples.subarray(Math.max(0, start - guard), end + tail),
        new Float32Array(Math.round(rate * phrase.pauseMs / 1000) - tail));
    }
    const joined = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
      joined.set(chunk, offset);
      offset += chunk.length;
    }
    const wav = pcmWav(joined, rate);
    parentPort.postMessage({ wav, modelMs:ready-started, synthesisMs:performance.now()-ready }, [wav]);
  } catch (error) {
    if (warm) return;
    parentPort.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
});

import type { KokoroTTS } from "kokoro-js";
import type { NarratorVoice } from "@dnd/shared";

export const narratorPreview = "The lantern flickers. Beyond the ruined archway, someone whispers, “You came back.”";

let model: Promise<KokoroTTS> | undefined;
function loadModel(): Promise<KokoroTTS> {
  model ??= import("kokoro-js").then(({ KokoroTTS }) =>
    KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" }),
  ).catch((error) => {
    model = undefined;
    throw error;
  });
  return model;
}

const cached = new Map<string, Buffer>();
const pending = new Map<string, Promise<Buffer>>();
let generation = Promise.resolve();

// The model emits float samples. PCM16 WAV is widely supported on phones and
// takes half the space of the library's default float WAV.
function pcmWav(samples: Float32Array, sampleRate: number): Buffer {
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
  return wav;
}

export function renderNarration(text: string, voice: NarratorVoice): Promise<Buffer> | null {
  const key = `${voice}:${text}`;
  const ready = cached.get(key);
  if (ready) {
    cached.delete(key);
    cached.set(key, ready);
    return Promise.resolve(ready);
  }
  const existing = pending.get(key);
  if (existing) return existing;
  if (pending.size >= 12) return null;

  const render = generation.then(async () => {
    const tts = await loadModel();
    const audio = await tts.generate(text, { voice });
    const wav = pcmWav(audio.audio, audio.sampling_rate);
    cached.set(key, wav);
    const oldest = cached.keys().next().value;
    if (cached.size > 32 && oldest !== undefined) cached.delete(oldest);
    return wav;
  }).finally(() => pending.delete(key));
  pending.set(key, render);
  generation = render.then(() => {}, () => {});
  return render;
}

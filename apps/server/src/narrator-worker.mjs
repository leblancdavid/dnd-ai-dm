import { parentPort } from "node:worker_threads";
import { KokoroTTS } from "kokoro-js";

let model;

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

parentPort.on("message", async ({ text, voice, warm }) => {
  try {
    const started = performance.now();
    model ??= KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
      dtype: "q8", device: "cpu",
    }).catch(error => {
      model = undefined;
      throw error;
    });
    const narrator = await model;
    if (warm) return;
    const ready = performance.now();
    // A small change in cadence separates quoted speech without switching narrators.
    const dialogue = /(?:^|[:,]\s*)[“"]/.test(text.trim());
    const speaker = text.match(/^(\p{Lu}[\p{L}’-]+)(?:\s+\p{Lu}[\p{L}’-]+)?\s+(?:says|asks|calls|whispers|replies|answers)\b/u)?.[1];
    const cadence = speaker ? (speaker.codePointAt(0) % 5 - 2) * 0.015 : 0;
    const audio = await narrator.generate(text, { voice, speed: dialogue ? 0.96 + cadence : 1 });
    const pause = /[:…]$/.test(text) ? 0.32 : /[.!?][”"]$/.test(text) ? 0.24 : /[!?]$/.test(text) ? 0.16 : /\.$/.test(text) ? 0.09 : 0;
    const samples = pause ? new Float32Array(audio.audio.length + Math.round(audio.sampling_rate * pause)) : audio.audio;
    if (pause) samples.set(audio.audio);
    const wav = pcmWav(samples, audio.sampling_rate);
    parentPort.postMessage({ wav, modelMs:ready-started, synthesisMs:performance.now()-ready }, [wav]);
  } catch (error) {
    if (warm) return;
    parentPort.postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
});

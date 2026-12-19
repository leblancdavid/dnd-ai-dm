import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import chapters from "./chapters.mjs";
import { clip } from "./narrate.mjs";

const work = "data/tutorial";
const output = "apps/web/public/tutorial";
mkdirSync(output, { recursive: true });
const image = (path, type) => `data:image/${type};base64,${readFileSync(path).toString("base64")}`;
const valley = image("apps/web/src/assets/ui/valley.webp", "webp");
const crest = image("apps/web/src/assets/ui/hero-crest.svg", "svg+xml");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  for (const [i, [id, title, tip]] of chapters.entries()) {
    const bookend = id === "intro" || id === "finish";
    const screenshot = bookend ? "" : image(`${work}/${id}.png`, "png");
    await page.setContent(`<style>
      body{margin:0;color:#fff3d6;background:linear-gradient(90deg,#100e17f5,#1a162273),url(${valley}) center/cover}
      main{height:744px;margin:30px;border:3px double #e4bd7c99;display:flex;align-items:center;
        justify-content:center;gap:30px;text-shadow:0 2px 12px #000}
      section{width:${bookend ? 1060 : 410}px;text-align:${bookend ? "center" : "left"}}
      header{font:600 21px Georgia;letter-spacing:5px;color:#f0c787}
      h1{font:normal ${bookend ? 94 : 64}px/1.05 Georgia;margin:28px 0}
      p{font:normal ${bookend ? 42 : 34}px/1.25 Georgia;margin:0;color:#ffe2af}
      aside{width:840px;text-align:center}
      aside img{max-width:100%;max-height:660px;width:100%;object-fit:contain;filter:drop-shadow(0 12px 24px #0009)}
      section img{filter:brightness(0) invert(.9) sepia(.7);width:${bookend ? 180 : 85}px;margin-bottom:24px}
    </style><main><section><img src="${crest}"><header>LOREKEEPER ${bookend ? "" : ` · ${String(i).padStart(2,"0")}`}</header>
      <h1>${title}</h1><p>${tip}</p></section>${bookend ? "" : `<aside><img src="${screenshot}"></aside>`}</main>`);
    await page.screenshot({ path: `${work}/${id}-slide.png` });
  }
} finally {
  await browser.close();
}

// The local narrator worker produces mono, signed 16-bit PCM at 24 kHz.
const chunks = [], index = [], frames = [];
let captions = "WEBVTT\n\n", bytes = 0;
const tempo = 1.2;
const seconds = () => bytes / 48000 / tempo;
const time = () => new Date(seconds() * 1000).toISOString().slice(11, 23);
function append(buffer) {
  chunks.push(buffer);
  bytes += buffer.length;
}
for (const [id, title, , lines] of chapters) {
  const start = Math.round(seconds() * 5) / 5;
  index.push({ title, start, text: lines.join(" ") });
  append(Buffer.alloc(24000));
  for (const text of lines) {
    const wav = readFileSync(clip(text));
    if (wav.readUInt32LE(24) !== 24000) throw Error("Unexpected narrator sample rate");
    const from = time();
    append(wav.subarray(44));
    captions += `${from} --> ${time()}\n${text}\n\n`;
    append(Buffer.alloc(16800));
  }
  append(Buffer.alloc(24000));
  frames.push(`file '${id}-slide.png'\nduration ${(Math.round(seconds() * 5) / 5 - start).toFixed(1)}`);
}
frames.push("file 'finish-slide.png'");
writeFileSync(`${work}/frames.txt`, frames.join("\n"));
writeFileSync(`${work}/audio.pcm`, Buffer.concat(chunks));
writeFileSync(`${output}/adventure.vtt`, captions.trimEnd() + "\n");
writeFileSync("apps/web/src/components/tutorial.json", JSON.stringify(index, null, 2) + "\n");
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-i", `${work}/frames.txt`,
  "-f", "s16le", "-ar", "24000", "-ac", "1", "-i", `${work}/audio.pcm`,
  "-t", seconds().toFixed(2), "-af", `atempo=${tempo}`, "-vf", "fps=5", "-c:v", "libx264",
  "-crf", "22", "-pix_fmt", "yuv420p", "-sc_threshold", "0",
  "-force_key_frames", index.map(c => c.start.toFixed(2)).join(","),
  "-c:a", "aac", "-b:a", "72k", "-movflags", "+faststart", `${output}/adventure.mp4`]);
console.log(`Rendered ${seconds().toFixed(1)} seconds`);

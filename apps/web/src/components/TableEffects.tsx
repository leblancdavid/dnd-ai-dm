import { useEffect, useState } from "react";

const key = "lorekeeper.effects.v1";
const defaults = { quiet: false, sound: false, music: false, wind: false, volume: 30 };
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
    return Object.keys(defaults).every(k => typeof saved[k] === typeof defaults[k as keyof typeof defaults])
      ? { ...defaults, ...saved } as typeof defaults : defaults;
  } catch { return defaults; }
}
let prefs = load();
let audio: AudioContext | undefined;
let master: GainNode | undefined;
let ambience: GainNode | undefined;
let timer: number | undefined;
let narrating = false;

function adjustVolume() {
  if (!audio || !master) return;
  const level = Math.max(0, Math.min(1, prefs.volume / 100));
  master.gain.setTargetAtTime(narrating ? level * .15 : level, audio.currentTime, .06);
}

function note(output: GainNode, frequency: number, delay: number, length: number, level: number) {
  const ctx = output.context;
  const tone = ctx.createOscillator();
  const gain = ctx.createGain();
  const at = ctx.currentTime + delay;
  tone.frequency.value = frequency;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(level, at + length * .15);
  gain.gain.exponentialRampToValueAtTime(.0001, at + length);
  tone.connect(gain).connect(output);
  tone.start(at);
  tone.stop(at + length);
}

export function cue(kind: "dice" | "tap" | "round" | "victory" | "high" | "low") {
  if (!prefs.sound || !master || document.hidden) return;
  const tones = { dice: [155, 243, 118, 194], tap: [480], round: [147, 220],
    victory: [294, 370, 440, 587], high: [659, 988, 1318], low: [195, 130] };
  const short = kind === "tap" || kind === "dice";
  tones[kind].forEach((hz, i) => note(master!, hz, i * (short ? .065 : .14), short ? .075 : .65, .16));
}

function stopBackground() {
  window.clearInterval(timer);
  timer = undefined;
  ambience?.disconnect();
  ambience = undefined;
}

function syncAudio() {
  if (document.hidden || !(prefs.music || prefs.wind || prefs.sound)) {
    stopBackground();
    if (audio?.state === "running") void audio.suspend();
    return;
  }
  if (!window.AudioContext) return;
  if (!audio) {
    audio = new AudioContext();
    master = audio.createGain();
    master.connect(audio.destination);
  }
  if (audio.state === "suspended") void audio.resume().catch(() => {});
  adjustVolume();
  if (timer !== undefined || !(prefs.music || prefs.wind)) return;
  ambience = audio.createGain();
  ambience.connect(master!);
  let bar = 0;
  const play = () => {
    if (!audio || !ambience || audio.state !== "running") return;
    if (prefs.music) {
      const chord = [[147, 220, 330, 440], [131, 196, 294, 392], [110, 165, 247, 330], [98, 147, 220, 294]][bar++ % 4];
      chord.forEach((hz, i) => note(ambience!, hz, i * .85, 5, .065));
    }
    if (prefs.wind) {
      const noise = audio.createBuffer(1, audio.sampleRate * 6, audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - .5) * Math.sin(Math.PI * i / samples.length);
      const breeze = audio.createBufferSource();
      breeze.buffer = noise;
      const filter = audio.createBiquadFilter();
      filter.frequency.value = 360;
      breeze.connect(filter).connect(ambience);
      breeze.start();
    }
  };
  play();
  timer = window.setInterval(play, 4500);
}

export function useTableEffects(speaking: boolean) {
  useEffect(() => {
    narrating = speaking;
    adjustVolume();
  }, [speaking]);
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-quiet", prefs.quiet);
    const interact = (event: MouseEvent) => {
      if (!audio || audio.state !== "running") syncAudio();
      if (event.target instanceof Element && event.target.closest("button,summary")) cue("tap");
    };
    document.addEventListener("click", interact);
    document.addEventListener("visibilitychange", syncAudio);
    return () => {
      root.removeAttribute("data-quiet");
      document.removeEventListener("click", interact);
      document.removeEventListener("visibilitychange", syncAudio);
      stopBackground();
      void audio?.close();
      audio = master = undefined;
    };
  }, []);
}

export function EffectsSettings() {
  const [settings, set] = useState(prefs);
  function update(change: Partial<typeof defaults>) {
    prefs = { ...prefs, ...change };
    set(prefs);
    document.documentElement.toggleAttribute("data-quiet", prefs.quiet);
    try { localStorage.setItem(key, JSON.stringify(prefs)); } catch { /* This visit only. */ }
    if (!("volume" in change)) stopBackground();
    syncAudio();
    if (change.sound) cue("dice");
  }
  return <fieldset className="table-effects">
    <legend>Effects & sound</legend>
    {(["quiet", "sound", "music", "wind"] as const).map(id => <label key={id}>
      <input type="checkbox" checked={settings[id]} onChange={e => update({ [id]: e.target.checked })} />
      {{ quiet: "Reduce visual effects", sound: "Dice and button sounds", music: "Ambient music", wind: "Wind ambience" }[id]}
    </label>)}
    <label>Effects volume <input type="range" min="0" max="100" value={settings.volume}
      onChange={e => update({ volume: e.target.valueAsNumber })} /> {settings.volume}%</label>
  </fieldset>;
}

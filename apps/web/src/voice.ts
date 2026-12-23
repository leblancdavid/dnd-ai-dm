import { useCallback, useEffect, useRef, useState } from "react";
import type { NarrationSource, NarratorVoice } from "@dnd/shared";
import { api } from "./api";

type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: any) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

function recognitionCtor(): (new () => RecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Browser dictation: press to start, press again (or stop speaking) to finish. */
export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [supported] = useState(() => recognitionCtor() !== null);
  const recognitionRef = useRef<RecognitionLike | null>(null);
  const onTextRef = useRef(onText);

  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  useEffect(() => () => {
    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onend = null;
      recognition.onerror = null;
      recognition.stop();
      recognitionRef.current = null;
    }
  }, []);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;

    const recognition = new Ctor();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event: any) => {
      const transcript = Array.from(event.results as ArrayLike<any>)
        .map((result: any) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) onTextRef.current(transcript);
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };
    recognition.onerror = () => {
      recognitionRef.current = null;
      setListening(false);
    };

    stopNarration();
    try {
      recognition.start();
      recognitionRef.current = recognition;
      setListening(true);
    } catch {
      setListening(false);
    }
  }, [listening, stop]);

  return { listening, supported, toggle, stop };
}

export function narrationSupported(): boolean {
  return typeof AudioContext === "function";
}

let audioContext: AudioContext | undefined;
let speed = 1;
let paused = false;
let updateRate: (() => void) | undefined;

export function setNarrationTempo(rate: number, pause: boolean) {
  speed = rate;
  paused = pause;
  updateRate?.();
}
let activePlayback: { controller: AbortController; reset: () => void; interruptible: boolean } | undefined;
const pendingNarration: Array<{ start: () => void; cancel?: () => void }> = [];
// Tabs share the HTTP/1 connection pool with live streams and table actions.
// Warm future clips on the host, but only hold one connection for audio.
const lookahead = 3;
let lastEnded: {at:number; messageId:string}|undefined;

export async function prepareNarration(): Promise<AudioContext> {
  audioContext ??= new AudioContext();
  if (audioContext.state !== "running") await audioContext.resume();
  return audioContext;
}

// HTML media time-stretches speech without transposing the narrator. Some
// mobile browsers unlock Web Audio but still refuse a new media element.
async function playClip(context: AudioContext, bytes: ArrayBuffer, signal: AbortSignal,
  report: (duration: number, elapsed: () => number, rate: number, offset: number) => void) {
  signal.throwIfAborted();
  if ("preservesPitch" in HTMLMediaElement.prototype) {
    const audio = new Audio();
    const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
    audio.preservesPitch = true;
    audio.src = url;
    // load() resets currentTime during cleanup. The transcript still samples
    // this clock until the next WAV starts, including across a render gap.
    let finishedAt: number | undefined;
    const elapsed = () => finishedAt ?? audio.currentTime * 1000;
    let started = false;
    let abort: () => void;
    try {
      await new Promise<void>((resolve, reject) => {
        function changeRate() {
          audio.playbackRate = speed;
          if (paused) audio.pause();
          else if (audio.paused) void audio.play().catch(reject);
          report(audio.duration * 1000, elapsed, paused ? 0 : speed, elapsed());
        }
        audio.onplaying = () => {
          if (started || signal.aborted) return;
          started = true;
          updateRate = changeRate;
          changeRate();
        };
        audio.onended = () => {
          finishedAt = audio.duration * 1000;
          resolve();
        };
        audio.onerror = () => reject(new Error("Unable to play the narrator audio."));
        abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        audio.playbackRate = speed;
        void audio.play().catch(reject);
      });
      return;
    } catch (error) {
      if (started || signal.aborted) throw error;
    } finally {
      if (started && !signal.aborted) updateRate = undefined;
      signal.removeEventListener("abort", abort!);
      audio.onplaying = audio.onerror = audio.onended = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    }
  }
  const buffer = await context.decodeAudioData(bytes);
  await playBuffer(context, buffer, signal, (elapsed, rate, offset) =>
    report(buffer.duration * 1000, elapsed, rate, offset));
}

function playBuffer(context: AudioContext, buffer: AudioBuffer, signal: AbortSignal,
  onStart: (elapsed: () => number, rate: number, offset: number) => void): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const stop = () => source.stop();
    source.onended = () => {
      if (updateRate === changeRate) updateRate = undefined;
      source.disconnect();
      signal.removeEventListener("abort", stop);
      resolve();
    };
    let startedAt = context.currentTime;
    let offset = 0;
    let rate = 0;
    const elapsed = () => Math.min(buffer.duration * 1000, offset + (context.currentTime - startedAt) * 1000 * rate);
    function changeRate() {
      offset = elapsed();
      startedAt = context.currentTime;
      rate = paused ? 0 : speed;
      source.playbackRate.value = rate;
      onStart(elapsed, rate, offset);
    }
    updateRate = changeRate;
    changeRate();
    source.start(startedAt);
    signal.addEventListener("abort", stop, { once: true });
  });
}

export function playNarration(
  token: string,
  voice: NarratorVoice,
  sources: NarrationSource[],
  options: {
    queue?: boolean;
    onPreparing: (preparing: boolean) => void;
    onWaitingForAudio?: (waiting: boolean) => void;
    onError: (message: string) => void;
    onPart?: (source: NarrationSource, durationMs: number, elapsedMs: () => number, rate: number, offsetMs: number, metrics?:import("./api").PlaybackMetrics) => void;
    onSettled?: () => void;
    continuation?: Promise<NarrationSource[]>;
  },
): void {
  if (!sources.length) return;
  if (!options.queue || activePlayback?.interruptible) stopNarration();
  const start = async () => {
    const playback = {
      // Live narration takes precedence over a manual replay or sample.
      interruptible: !options.queue,
      controller: new AbortController(),
      reset: () => {
        options.onPreparing(false);
        options.onWaitingForAudio?.(false);
        options.onSettled?.();
      },
    };
    activePlayback = playback;
    const { signal } = playback.controller;
    let lastProgress = performance.now();
    let clock: (() => number) | undefined;
    let position = 0;
    const watchdog = window.setInterval(() => {
      const now = performance.now();
      const elapsed = clock?.() ?? 0;
      if ((paused && clock) || elapsed > position) lastProgress = now;
      position = elapsed;
      if (now - lastProgress < 25_000) return;
      stopNarration();
      options.onError("Narration stalled. Showing the text. Turn Read aloud back on to retry.");
    }, 1000);
    signal.addEventListener("abort", () => window.clearInterval(watchdog), { once: true });
    try {
      const ready = prepareNarration();
      if (audioContext?.state !== "running") options.onWaitingForAudio?.(true);
      // A browser can leave resume() pending until a user gesture. Request
      // the first clip now, before later draft prefetches occupy the worker.
      let download: Promise<void> | undefined;
      const fetchClip = (source: NarrationSource) => {
        const start = () => api.narration(token, voice, source, signal);
        const clip = download ? download.then(start) : start();
        download = clip.then(() => {}, () => {});
        return clip;
      };
      const bufferSources = (parts: NarrationSource[]) => {
        const warm = (source: NarrationSource) => {
          void api.prefetchNarration(token, voice, source).catch(() => {});
        };
        let clip = parts.length ? fetchClip(parts[0]) : undefined;
        parts.slice(1, lookahead + 1).forEach(warm);
        return async () => {
          for (const [index, source] of parts.entries()) {
            const waiting=performance.now();
            const {audio,headersMs,bufferMs} = await clip!;
            const waitMs=performance.now()-waiting;
            signal.throwIfAborted();
            if (parts[index + 1]) clip = fetchClip(parts[index + 1]);
            const next = parts[index + lookahead + 1];
            if (next) warm(next);
            options.onPreparing(false);
            lastProgress = performance.now();
            let first=true;
            await playClip(context, audio, signal, (duration, elapsedMs, rate, offset) => {
              clock = elapsedMs;
              const metrics=first && "messageId" in source ? {
                headersMs,bufferMs,waitMs,gapMs:lastEnded && performance.now()-lastEnded.at,
                betweenMessages:!!lastEnded && lastEnded.messageId!==source.messageId,
              } : undefined;
              first=false;
              options.onPart?.(source,duration,elapsedMs,rate,offset,metrics);
            });
            clock = undefined;
            lastProgress = performance.now();
            if (!signal.aborted && "messageId" in source) lastEnded={at:performance.now(),messageId:source.messageId};
          }
        };
      };
      const playFirst = bufferSources(sources);
      const remaining = options.continuation?.then((saved) => ({
        saved, play: signal.aborted ? undefined : bufferSources(saved.slice(1)),
      }));
      const context = await ready;
      signal.throwIfAborted();
      lastProgress = performance.now();
      options.onWaitingForAudio?.(false);
      options.onPreparing(true);
      if (remaining) {
        let playedDraft = false;
        try {
          await playFirst();
          playedDraft = true;
        } catch {
          signal.throwIfAborted();
        }
        const { saved, play } = await remaining;
        signal.throwIfAborted();
        if (!playedDraft) await bufferSources(saved.slice(0, 1))();
        await play?.();
      } else {
        await playFirst();
      }
    } catch (error) {
      if (!signal.aborted) {
        for (const { cancel } of pendingNarration.splice(0)) cancel?.();
        playback.controller.abort();
        options.onError(error instanceof Error ? error.message : "The narrator couldn’t play this passage.");
      }
    } finally {
      window.clearInterval(watchdog);
      if (activePlayback === playback) {
        activePlayback = undefined;
        playback.reset();
        pendingNarration.shift()?.start();
      }
    }
  };
  if (activePlayback) pendingNarration.push({ start: () => void start(), cancel: options.onSettled });
  else void start();
}

export function stopNarration(): void {
  lastEnded=undefined;
  paused = false;
  updateRate = undefined;
  const playback = activePlayback;
  activePlayback = undefined;
  for (const { cancel } of pendingNarration.splice(0)) cancel?.();
  playback?.controller.abort();
  playback?.reset();
}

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
let activePlayback: { controller: AbortController; onPreparing: (preparing: boolean) => void } | undefined;
const pendingNarration: Array<() => void> = [];

export async function prepareNarration(): Promise<AudioContext> {
  audioContext ??= new AudioContext();
  if (audioContext.state !== "running") await audioContext.resume();
  return audioContext;
}

function playClip(context: AudioContext, buffer: AudioBuffer, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve) => {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const stop = () => source.stop();
    source.onended = () => {
      source.disconnect();
      signal.removeEventListener("abort", stop);
      resolve();
    };
    source.start();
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
    onError: (message: string) => void;
  },
): void {
  if (!sources.length) return;
  if (!options.queue) stopNarration();
  const start = async () => {
    const playback = { controller: new AbortController(), onPreparing: options.onPreparing };
    activePlayback = playback;
    const { signal } = playback.controller;
    try {
      options.onPreparing(true);
      const context = await prepareNarration();
      const loadClip = async (source: NarrationSource) => {
        signal.throwIfAborted();
        const bytes = await api.narration(token, voice, source, signal);
        return context.decodeAudioData(bytes);
      };
      let clip = await loadClip(sources[0]);
      options.onPreparing(false);
      for (const next of sources.slice(1)) {
        [, clip] = await Promise.all([playClip(context, clip, signal), loadClip(next)]);
      }
      await playClip(context, clip, signal);
    } catch (error) {
      if (!signal.aborted) {
        pendingNarration.length = 0;
        playback.controller.abort();
        options.onError(error instanceof Error ? error.message : "The narrator couldn’t play this passage.");
      }
    } finally {
      if (activePlayback === playback) {
        activePlayback = undefined;
        options.onPreparing(false);
        pendingNarration.shift()?.();
      }
    }
  };
  if (activePlayback) pendingNarration.push(() => void start());
  else void start();
}

export function stopNarration(): void {
  const playback = activePlayback;
  activePlayback = undefined;
  pendingNarration.length = 0;
  playback?.controller.abort();
  playback?.onPreparing(false);
}

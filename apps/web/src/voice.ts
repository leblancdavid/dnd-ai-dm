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
let activePlayback: { controller: AbortController; reset: () => void } | undefined;
const pendingNarration: Array<() => void> = [];
const bufferedClips = 4;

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
    onWaitingForAudio?: (waiting: boolean) => void;
    onError: (message: string) => void;
    onPart?: (source: NarrationSource | null) => void;
  },
): void {
  if (!sources.length) return;
  if (!options.queue) stopNarration();
  const start = async () => {
    const playback = {
      controller: new AbortController(),
      reset: () => {
        options.onPreparing(false);
        options.onWaitingForAudio?.(false);
        options.onPart?.(null);
      },
    };
    activePlayback = playback;
    const { signal } = playback.controller;
    try {
      const ready = prepareNarration();
      if (audioContext?.state !== "running") options.onWaitingForAudio?.(true);
      const context = await ready;
      signal.throwIfAborted();
      options.onWaitingForAudio?.(false);
      options.onPreparing(true);
      const clips: Promise<AudioBuffer>[] = [];
      const bufferClip = (source: NarrationSource) => {
        const clip = api.narration(token, voice, source, signal).then((bytes) => context.decodeAudioData(bytes));
        // Report a failed clip when playback reaches it, without interrupting
        // the clips already ready to play.
        void clip.catch(() => {});
        clips.push(clip);
      };
      sources.slice(0, bufferedClips).forEach(bufferClip);
      for (const [index, source] of sources.entries()) {
        const clip = await clips.shift()!;
        signal.throwIfAborted();
        const next = sources[index + bufferedClips];
        if (next) bufferClip(next);
        options.onPreparing(false);
        options.onPart?.(source);
        await playClip(context, clip, signal);
      }
    } catch (error) {
      if (!signal.aborted) {
        pendingNarration.length = 0;
        playback.controller.abort();
        options.onError(error instanceof Error ? error.message : "The narrator couldn’t play this passage.");
      }
    } finally {
      if (activePlayback === playback) {
        activePlayback = undefined;
        playback.reset();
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
  playback?.reset();
}
